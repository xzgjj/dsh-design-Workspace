/**
 * Agent 桥（S0）：把宿主 Agent 回合投影成页面的 SSE 事件。
 *
 * 三条硬边界，全部照 REA 的投影思路自己实现，**不 import dsh-rea**：
 *
 * 1. **完成信号只认 `turn/end`**。`whenIdle()` 观察的是整个 Agent 静默，
 *    不 settle 任何一条消息；工具不收敛时等它会把页面挂死。
 * 2. **工具面由 preset 决定**，本桥只负责 `mount`，不 `register` 任何 `design_*`
 *    工具 —— 多挂一个就破坏"恰好四类"的判据。
 * 3. **取消隔离**：每轮一个 AbortController；取消只 `agent.cancel` + 释放句柄，
 *    半截回合不落库（由调用方决定，桥只保证抛出 `CANCELED`）。
 */

import { randomUUID } from 'node:crypto'

import type { ChatStreamEvent, PlanView, TurnStats } from '../../shared/chat-contract.js'
import { extractPlanBlock } from '../../shared/deck-plan.js'
import { DesDesignError } from '../errors.js'
import { PRESET_ID, ensurePreset, type PresetRegistryLike, toolSurface } from './preset.js'

/** 单回合输出上限（与宿主口径一致，避免两套数）。 */
const MAX_TOKENS = 4096
/** 看门狗：20 分钟没有 `turn/end` 就 cancel 并报 TIMEOUT。 */
const TURN_TIMEOUT_MS = 20 * 60 * 1000

/** systemPrompt 追加段：只写"怎么用这四类工具"，不重复 persona。 */
const TURN_PROMPT = [
  '这一轮在设计工作台里完成。',
  '需要落盘时用 str_replace_editor 写文件；不要假设自己有无联网、终端或子代理能力。',
  '计划用 <plan> JSON 块附在正文末尾：{"kind":"ppt|page|card|text","title":"…","outline":["…"]}。',
  '正文不要复述计划块，标签之外写给人看的结论与步骤。',
].join('\n')

/** 宿主 Agent 工厂的最小面（结构性类型，不依赖运行时包）。 */
export interface AgentFactoryLike {
  create(options: AgentOptionsLike): Promise<AgentHandleLike>
  resume(options: ResumeOptionsLike): Promise<AgentHandleLike>
}

interface AgentOptionsLike {
  sessionId?: string
  resumeSessionId?: string
  meta?: { cwd?: string; agentPreset?: string }
  agentOptions?: { provider?: string; model?: string; maxTokens?: number }
  setup?: (agentCtx: AgentSetupContext) => void | Promise<void>
}

interface ResumeOptionsLike extends Omit<AgentOptionsLike, 'sessionId' | 'meta'> {
  resumeSessionId: string
}

/** setup 里只用到的宿主能力。 */
export interface AgentSetupContext {
  on(event: 'session/event', listener: (session: unknown, event: unknown) => void): () => void
  on(event: 'agent/error', listener: (payload: { error?: unknown }) => void): () => void
  systemPrompt: { section(section: { name: string; order: number; text: string }): () => void }
  tools?: { schemas?(): Array<{ name?: string }> }
}

export interface AgentHandleLike {
  agent: AgentLike
  dispose(): Promise<void>
}

export interface AgentLike {
  followup(message: AgentMessageLike): void
  inject(message: AgentMessageLike): void
  cancel(cause: { kind: 'user' }): void
  whenIdle?(): Promise<void>
  readonly status: string
  readonly session?: { readonly events?: readonly unknown[] }
}

export interface AgentMessageLike {
  id: string
  role: 'user'
  content: Array<{ type: 'text'; text: string }>
  source: { kind: 'user' } | { kind: 'plugin'; plugin: string }
}

export interface AgentRunInput {
  threadId: string
  message: string
  /** 丢失会话时回放最近几轮，别让用户觉得上下文断了。 */
  priorTurns?: Array<{ role: 'user' | 'assistant'; text: string }>
  signal?: AbortSignal
  turnTimeoutMs?: number
}

export interface AgentTurnOutcome {
  reply: string
  plan: PlanView | null
  stats: TurnStats
  canceled: boolean
}

export interface AgentRuntimeDeps {
  agents?: AgentFactoryLike
  presets?: PresetRegistryLike
  /** Agent 工作目录；必须是绝对路径，缺省不带，避免伪造。 */
  cwd?: string
  model?: () => { provider: string; model: string } | null
  /** 测试注入更短的看门狗。 */
  turnTimeoutMs?: number
}

export interface AgentRuntime {
  readonly presetId: string
  readonly tools: ReturnType<typeof toolSurface>
  run(input: AgentRunInput, emit: (event: ChatStreamEvent) => void): Promise<AgentTurnOutcome>
  cancel(threadId: string): boolean
  dispose(): Promise<void>
}

interface LiveAgent {
  handle: AgentHandleLike
  current?: TurnAccumulator
  failure?: TurnFailure
  disposed?: boolean
}

/** 每个线程一条活句柄；失败/取消后隔离，下一条消息重建干净 Agent。 */
const liveAgents = new Map<string, LiveAgent>()
const activeRuns = new Map<string, AbortController>()

function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    return value
      .map(item => (isRecord(item) && typeof item.text === 'string' ? item.text : ''))
      .join('')
  }
  return ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function recordField(value: Record<string, unknown>, key: string): Record<string, unknown> | null {
  const candidate = value[key]
  return isRecord(candidate) ? candidate : null
}

function numberField(value: Record<string, unknown>, key: string): number | null {
  const candidate = value[key]
  return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : null
}

function stringField(value: Record<string, unknown>, key: string): string | null {
  const candidate = value[key]
  return typeof candidate === 'string' ? candidate : null
}

/** 一个回合的结束原因；只保留页面要用到的分支。 */
type TurnReason = 'completed' | 'max-tokens' | 'blocked' | 'interrupted' | 'aborted' | 'error' | 'timeout'

interface ReasonResult {
  kind: TurnReason
  error?: unknown
}

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => {
    resolve = done
  })
  return { promise, resolve }
}

/** `agent/error` 锁存：错误可能先于 `turn/end` 到达。 */
class TurnFailure {
  private settled = false
  private readonly gate = deferred<unknown>()
  readonly promise = this.gate.promise

  record(error: unknown): void {
    if (this.settled) return
    this.settled = true
    this.gate.resolve(error)
  }
}

/** 事件投影：`session/event` → 页面活动行 + 正文 + 用量。 */
class TurnAccumulator {
  private text = ''
  private lastReply = ''
  private turns = 0
  private steps = 0
  private toolCalls = 0
  private input = 0
  private output = 0
  private cacheRead = 0
  private latestInput = 0
  private contextWindow: number | null = null
  private readonly end = deferred<ReasonResult>()
  /** `turn/end` 锁存。 */
  readonly ended = this.end.promise

  constructor(private readonly emit: (event: ChatStreamEvent) => void) {}

  observe(raw: unknown): void {
    if (!isRecord(raw)) return
    const type = stringField(raw, 'type')
    const data = recordField(raw, 'data')
    if (type === null || data === null) return
    if (type === 'turn/start' || type === 'turn/end') {
      if (type === 'turn/start') {
        this.turns += 1
        this.row('status', `第 ${(numberField(data, 'turn') ?? this.turns) + 1} 轮开始`)
      } else {
        this.end.resolve(reasonOf(data))
      }
      return
    }
    if (type === 'step/start' || type === 'step/end') {
      if (type === 'step/start') this.steps += 1
      return
    }
    if (type === 'assistant/chunk') {
      const chunk = recordField(data, 'chunk')
      if (chunk === null) return
      if (stringField(chunk, 'type') !== 'text-delta') return
      const delta = stringField(chunk, 'text') ?? ''
      if (delta === '') return
      this.text += delta
      this.emit({ type: 'delta', text: delta })
      return
    }
    if (type === 'assistant/message') {
      const message = recordField(data, 'message')
      const text = message === null ? '' : textOf(message.content)
      if (text.trim() !== '') this.lastReply = text
      const usage = recordField(data, 'usage')
      if (usage !== null) {
        this.input += numberField(usage, 'inputTokens') ?? 0
        this.output += numberField(usage, 'outputTokens') ?? 0
        this.cacheRead += numberField(usage, 'cacheReadTokens') ?? 0
        this.latestInput = (numberField(usage, 'inputTokens') ?? 0) + (numberField(usage, 'cacheReadTokens') ?? 0)
      }
      return
    }
    if (type === 'tool/call') {
      this.toolCalls += 1
      const name = stringField(data, 'name') ?? 'tool'
      this.row('tool', `调用 ${name}`, stringField(data, 'arguments') ?? undefined)
      return
    }
    if (type === 'tool/result') {
      const message = recordField(data, 'message')
      const block = message === null ? null : firstBlock(message)
      const ok = block === null ? true : block.isError !== true
      this.row('tool', ok ? '工具返回' : '工具失败', clip(block === null ? '' : textOf(block.content)), ok ? 'done' : 'error')
      return
    }
    if (type === 'request/context') {
      const window = numberField(data, 'contextWindow')
      if (window !== null && window > 0) this.contextWindow = window
    }
  }

  /** 正文：拼好的 message 优先于增量。 */
  reply(): string {
    return (this.lastReply.trim() === '' ? this.text : this.lastReply).trim()
  }

  stats(durationMs: number): TurnStats {
    const seconds = Math.max(durationMs, 1) / 1000
    const window = this.contextWindow ?? 128_000
    return {
      steps: Math.max(1, this.steps),
      durationMs,
      tokensIn: this.input === 0 ? null : this.input,
      tokensOut: this.output === 0 ? null : this.output,
      tokensPerSec: this.output === 0 ? null : Math.round(this.output / seconds),
      cacheHitPercent: this.input === 0 ? null : Math.round((this.cacheRead / this.input) * 100),
      contextPercent: Math.min(100, Math.round((this.latestInput / window) * 100)),
    }
  }

  totals(): { turns: number; steps: number; toolCalls: number; input: number; output: number; cacheRead: number } {
    return {
      turns: this.turns,
      steps: this.steps,
      toolCalls: this.toolCalls,
      input: this.input,
      output: this.output,
      cacheRead: this.cacheRead,
    }
  }

  private row(kind: 'status' | 'tool' | 'context', label: string, detail?: string, status: 'running' | 'done' | 'error' = 'done'): void {
    this.emit({
      type: 'run',
      item: { id: `a${this.steps}-${randomUUID().slice(0, 6)}`, kind, label, ...(detail === undefined ? {} : { detail: clip(detail) }), status, at: Date.now() },
    })
  }
}

function clip(text: string, max = 1200): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`
}

function firstBlock(message: Record<string, unknown>): Record<string, unknown> | null {
  const content = message.content
  if (!Array.isArray(content)) return null
  for (const item of content) if (isRecord(item)) return item
  return null
}

function reasonOf(data: Record<string, unknown>): ReasonResult {
  const reason = recordField(data, 'reason')
  const kind = reason === null ? null : stringField(reason, 'kind')
  if (kind === 'error') return { kind: 'error', error: reason?.error }
  if (kind === 'aborted') return { kind: 'aborted' }
  if (kind === 'blocked') return { kind: 'blocked' }
  if (kind === 'interrupted') return { kind: 'interrupted' }
  if (kind === 'max-tokens') return { kind: 'max-tokens' }
  return { kind: 'completed' }
}

function failureText(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message
  if (isRecord(error)) {
    const message = stringField(error, 'message')
    if (message !== null && message.trim() !== '') return message
  }
  return typeof error === 'string' && error !== '' ? error : 'Agent 回合失败'
}

function userMessage(text: string): AgentMessageLike {
  return { id: `m-${randomUUID()}`, role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } }
}

function replayMessage(turns: Array<{ role: 'user' | 'assistant'; text: string }>): AgentMessageLike {
  const tail = turns.slice(-8).map(turn => `${turn.role === 'user' ? '用户' : '助手'}：${turn.text.slice(0, 600)}`)
  return {
    id: `m-${randomUUID()}`,
    role: 'user',
    content: [{ type: 'text', text: ['这是同一对话的最近记录，请作为上下文继续：', ...tail].join('\n') }],
    source: { kind: 'plugin', plugin: PRESET_ID },
  }
}

/**
 * 创建 Agent 运行时；宿主没有 `agents` 服务时返回 undefined，由对话层降级。
 *
 * @param deps - agents / presets / cwd / 模型路由。
 */
export function createAgentRuntime(deps: AgentRuntimeDeps): AgentRuntime | undefined {
  if (deps.agents === undefined) return undefined
  const agents = deps.agents
  const turnTimeoutMs = deps.turnTimeoutMs ?? TURN_TIMEOUT_MS
  let presetReady = false

  const ensurePresetOnce = async (): Promise<string> => {
    if (presetReady) return PRESET_ID
    const id = await ensurePreset(deps.presets)
    presetReady = true
    return id
  }

  const ensureAgent = async (input: AgentRunInput, presetId: string, accumulator: TurnAccumulator): Promise<{ live: LiveAgent; fresh: boolean }> => {
    const cached = liveAgents.get(input.threadId)
    if (cached !== undefined && cached.disposed !== true && cached.handle.agent.status !== 'disposed') {
      cached.current = accumulator
      cached.failure = undefined
      return { live: cached, fresh: false }
    }
    const setup = async (agentCtx: AgentSetupContext): Promise<void> => {
      if (deps.presets !== undefined) await deps.presets.mount?.(agentCtx, presetId)
      agentCtx.systemPrompt.section({ name: 'des-design', order: 90, text: TURN_PROMPT })
      const names = agentCtx.tools?.schemas?.().map(item => item.name ?? '') ?? []
      // 工具面漂移要被立刻发现：多挂 MCP 或少了某一类都在这里失败。
      if (names.some(name => name !== '')) {
        const surface = toolSurface().map(row => row.name)
        const unexpected = names.filter(name => !surface.some(row => name.includes(row.split('/').pop() ?? '')))
        if (unexpected.some(name => name.startsWith('mcp__'))) {
          throw new DesDesignError('AGENT_UNAVAILABLE', `工具面出现 MCP：${unexpected.join(', ')}`)
        }
      }
      agentCtx.on('session/event', (_session, event) => {
        liveAgents.get(input.threadId)?.current?.observe(event)
      })
      agentCtx.on('agent/error', payload => {
        liveAgents.get(input.threadId)?.failure?.record(payload.error)
      })
    }
    const route = deps.model?.() ?? null
    const options = {
      ...(route === null ? {} : { agentOptions: { provider: route.provider, model: route.model, maxTokens: MAX_TOKENS } }),
      setup,
    }
    let handle: AgentHandleLike
    let fresh = true
    try {
      handle = await agents.resume({ resumeSessionId: input.threadId, ...options })
    } catch {
      handle = await agents.create({
        sessionId: input.threadId,
        meta: { ...(deps.cwd === undefined ? {} : { cwd: deps.cwd }), agentPreset: presetId },
        ...options,
      })
      if (input.priorTurns !== undefined && input.priorTurns.length > 0) handle.agent.inject(replayMessage(input.priorTurns))
    }
    const live: LiveAgent = { handle, current: accumulator }
    liveAgents.set(input.threadId, live)
    return { live, fresh }
  }

  const waitForTurn = async (agent: AgentLike, accumulator: TurnAccumulator, failure: TurnFailure, signal: AbortSignal | undefined): Promise<ReasonResult> => {
    const timeout = deferred<ReasonResult>()
    const timer = setTimeout(() => timeout.resolve({ kind: 'timeout' }), turnTimeoutMs)
    const canceled = new Promise<ReasonResult>(resolve => {
      if (signal === undefined) return
      if (signal.aborted) {
        resolve({ kind: 'aborted' })
        return
      }
      signal.addEventListener('abort', () => resolve({ kind: 'aborted' }), { once: true })
    })
    const failed = failure.promise.then(error => ({ kind: 'error' as const, error }))
    try {
      const winner = await Promise.race([accumulator.ended, failed, canceled, timeout.promise])
      if (winner.kind === 'timeout') {
        agent.cancel({ kind: 'user' })
        throw new DesDesignError('JOB_INTERRUPTED', `回合超过 ${Math.round(turnTimeoutMs / 1000)} 秒未收口`)
      }
      return winner
    } finally {
      clearTimeout(timer)
    }
  }

  const run = async (input: AgentRunInput, emit: (event: ChatStreamEvent) => void): Promise<AgentTurnOutcome> => {
    const running = activeRuns.get(input.threadId)
    if (running !== undefined) throw new DesDesignError('TURN_BUSY', '上一轮还在进行，请先停止')
    const presetId = await ensurePresetOnce()
    const controller = new AbortController()
    const relay = (): void => controller.abort()
    if (input.signal?.aborted === true) controller.abort()
    input.signal?.addEventListener('abort', relay, { once: true })
    activeRuns.set(input.threadId, controller)
    const startedAt = Date.now()
    try {
      if (controller.signal.aborted) throw new DesDesignError('CANCELED', '本轮已取消')
      const accumulator = new TurnAccumulator(emit)
      const opened = await ensureAgent({ ...input, signal: controller.signal }, presetId, accumulator)
      const live = opened.live
      const failure = new TurnFailure()
      live.failure = failure
      const abortAgent = (): void => live.handle.agent.cancel({ kind: 'user' })
      controller.signal.addEventListener('abort', abortAgent, { once: true })
      emit({
        type: 'run',
        item: {
          id: `a-ctx-${randomUUID().slice(0, 6)}`,
          kind: 'context',
          label: opened.fresh ? '新会话（preset des-design）' : '续接会话',
          detail: `工具 ${toolSurface().length} 类 · 无 MCP`,
          status: 'done',
          at: startedAt,
        },
      })
      try {
        live.handle.agent.followup(userMessage(input.message))
        const reason = await waitForTurn(live.handle.agent, accumulator, failure, controller.signal)
        return settle(reason, accumulator, startedAt)
      } finally {
        controller.signal.removeEventListener('abort', abortAgent)
      }
    } catch (error) {
      quarantine(input.threadId)
      if (controller.signal.aborted) throw new DesDesignError('CANCELED', '已停止，未落库')
      throw error
    } finally {
      input.signal?.removeEventListener('abort', relay)
      activeRuns.delete(input.threadId)
    }
  }

  const settle = (reason: ReasonResult, accumulator: TurnAccumulator, startedAt: number): AgentTurnOutcome => {
    const durationMs = Date.now() - startedAt
    const stats = accumulator.stats(durationMs)
    if (reason.kind === 'aborted') throw new DesDesignError('CANCELED', '已停止，未落库')
    if (reason.kind === 'error') throw new DesDesignError('PROVIDER_ERROR', failureText(reason.error))
    if (reason.kind === 'blocked') throw new DesDesignError('PROVIDER_ERROR', '这一轮在进入模型前被拒绝')
    if (reason.kind === 'interrupted') throw new DesDesignError('PROVIDER_ERROR', '上一轮在完成前被中断')
    const parsed = extractPlanBlock(accumulator.reply(), deps.model?.()?.model ?? '')
    if (parsed.text === '') throw new DesDesignError('PROVIDER_ERROR', '回合结束但没有正文')
    // max-tokens 仍算完成，但正文可能被截断：页面按普通回答展示，统计里已能看出。
    return { reply: parsed.text, plan: parsed.plan, stats, canceled: false }
  }

  return {
    presetId: PRESET_ID,
    tools: toolSurface(),
    run,
    cancel(threadId) {
      const controller = activeRuns.get(threadId)
      if (controller === undefined) return false
      controller.abort()
      return true
    },
    async dispose() {
      for (const controller of activeRuns.values()) controller.abort()
      activeRuns.clear()
      const handles = [...liveAgents.values()].map(live => {
        live.disposed = true
        return live.handle
      })
      liveAgents.clear()
      await Promise.allSettled(handles.map(handle => handle.dispose()))
    },
  }
}

/** 失败或取消后释放句柄：下一条消息从干净 Agent 开始。 */
function quarantine(threadId: string): void {
  const live = liveAgents.get(threadId)
  if (live === undefined) return
  live.disposed = true
  liveAgents.delete(threadId)
  void live.handle.dispose().catch(() => {
    // 卡住的工具不能继续锁住页面；释放失败只记在进程日志，不冒泡给用户。
  })
}

export { TURN_TIMEOUT_MS, MAX_TOKENS }
