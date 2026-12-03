/**
 * 对话业务层：校验请求、编排模型、落库、产出事件流。
 *
 * 路由只负责把事件编码成 SSE；这里不碰 HTTP，也不碰 DOM，便于用假模型单测。
 */

import { randomUUID } from 'node:crypto'

import type {
  ActivityItem,
  ChatHistory,
  ChatRequest,
  ChatStreamEvent,
  ChatTurn,
  SkillOption,
} from '../../shared/chat-contract.js'
import type { ProjectKind } from '../../shared/contract.js'
import { isRecord } from '../../shared/guards.js'
import { DesDesignError } from '../errors.js'
import { runDesignChat, type ModelDeps, type ChatOutcome } from '../conversation/model-chat.js'
import type { AgentRuntime } from '../conversation/agent-bridge.js'
import { listDesignSkills } from '../conversation/skills.js'
import { appendTurn, ensureThread, readHistory } from '../conversation/thread-store.js'

const KINDS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']
const MAX_MESSAGE = 8000

export interface ChatServiceDeps {
  dataDir: string
  model: ModelDeps
  host: { get(name: string): unknown }
  /** 宿主提供 `agents` 时才注入；缺省走裸模型，保持旧行为可回归。 */
  agent?: AgentRuntime
}

export type EventSink = (event: ChatStreamEvent) => void

function activity(kind: ActivityItem['kind'], label: string, detail: string | undefined, status: ActivityItem['status'], index: number): ActivityItem {
  return { id: `a${index}-${randomUUID().slice(0, 4)}`, kind, label, ...(detail === undefined ? {} : { detail }), status, at: Date.now() }
}

function pickString(value: unknown, max: number): string | undefined {
 if (typeof value !== 'string') return undefined
 const text = value.trim()
 return text === '' ? undefined : text.slice(0, max)
}

function pickMentions(value: unknown): string[] | undefined {
 if (!Array.isArray(value)) return undefined
 const rows = value.filter((item): item is string => typeof item === 'string' && item.length <= 260).slice(0, 20)
 return rows.length === 0 ? undefined : rows
}

function pickIntent(value: unknown): ProjectKind | undefined {
 return typeof value === 'string' && KINDS.includes(value as ProjectKind) ? (value as ProjectKind) : undefined
}

function validateRequest(body: unknown): ChatRequest {
 if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
 const message = typeof body.message === 'string' ? body.message : ''
 if (message.trim() === '') throw new DesDesignError('BAD_REQUEST', '消息不能为空')
 if (message.length > MAX_MESSAGE) throw new DesDesignError('BAD_REQUEST', `消息超过 ${MAX_MESSAGE} 字`)
 const request: ChatRequest = { message: message.trim() }
 const threadId = pickString(body.threadId, 64)
 const skill = pickString(body.skill, 64)
 const mentions = pickMentions(body.mentions)
 const intent = pickIntent(body.intent)
 if (threadId !== undefined) request.threadId = threadId
 if (skill !== undefined) request.skill = skill
 if (mentions !== undefined) request.mentions = mentions
 if (intent !== undefined) request.intent = intent
 return request
}

/** 对话服务；`dataDir` 在构造时固定。 */
export class ChatService {
  constructor(private readonly deps: ChatServiceDeps) {}

  /**
   * 跑一轮并逐条推事件。
   *
   * 有 `agent` 时走 Agent 回合（`turn/end` 收口）；没有时退回裸模型，
   * 保证未注入 Agent 的宿主（测试桩、旧 profile）行为不变。
   *
   * @param body - `POST /chat/stream` 请求体。
   * @param signal - 客户端断开时中止。
   * @param emit - 事件出口；实现方负责编码与背压失败后的静默。
   */
  async stream(body: unknown, signal: AbortSignal, emit: EventSink): Promise<void> {
    const request = validateRequest(body)
    const agent = this.deps.agent
    // 先判能力再建线程：没有模型也没有 Agent 时不留空线程，刷新列表里就不会出现"点进去什么都没有"。
    if (agent === undefined && (this.deps.model.llm === undefined || this.deps.model.selection() === null)) {
      throw new DesDesignError('NO_MODEL', '宿主没有可用的默认模型，请先在设置里选择模型')
    }
    const thread = await ensureThread(this.deps.dataDir, request.threadId, request.message)
    const items: ActivityItem[] = []
    // 所有出口都过这一层：Agent 桥推来的活动行也要进落库的 activity。
    const send: EventSink = event => {
      if (event.type === 'run') items.push(event.item)
      emit(event)
    }
    const push = (kind: ActivityItem['kind'], label: string, detail?: string): void => {
      const item = activity(kind, label, detail, 'done', items.length)
      items.push(item)
      emit({ type: 'run', item })
    }

    push('context', '读取对话上下文', request.mentions !== undefined && request.mentions.length > 0 ? `引用 ${request.mentions.length} 个文件` : undefined)
    push('status', agent === undefined ? '模型生成中' : 'Agent 回合', agent === undefined ? this.deps.model.selection()?.model : agent.presetId)

    let outcome: Pick<ChatOutcome, 'reply' | 'plan' | 'stats' | 'canceled'>
    try {
      outcome = agent === undefined
        ? await runDesignChat(this.deps.model, request, { signal, onDelta: text => send({ type: 'delta', text }) })
        : await agent.run(
          { threadId: thread.id, message: request.message, priorTurns: await this.priorTurns(thread.id), signal },
          send,
        )
    } catch (error) {
      const code = error instanceof DesDesignError ? error.code : 'INTERNAL'
      const message = error instanceof Error ? error.message : String(error)
      // 取消是中性事件，不是失败：前端按 notice 展示，且**不写**半截轮次。
      emit({ type: 'error', code, message, ...(code === 'CANCELED' ? { canceled: true } : {}) })
      return
    }

    if (outcome.plan !== null) {
      push('status', '计划已生成', `${outcome.plan.kind} · ${outcome.plan.outline.length} 条`)
      emit({ type: 'plan', plan: outcome.plan })
    }

    const turn: ChatTurn = {
      id: `turn-${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      threadId: thread.id,
      prompt: request.message,
      reply: outcome.reply,
      activity: items,
      stats: { ...outcome.stats, steps: Math.max(outcome.stats.steps, items.length) },
      plan: outcome.plan,
      canceled: outcome.canceled,
      createdAt: Date.now(),
    }
    await appendTurn(this.deps.dataDir, turn)
    emit({ type: 'done', threadId: thread.id, turn })
  }

  /** 停当前回合；返回是否真的停到了东西。 */
  cancel(threadId: string): boolean {
    if (this.deps.agent === undefined || typeof threadId !== 'string' || threadId === '') return false
    return this.deps.agent.cancel(threadId)
  }

  /** 模型助手页要展示的"我到底挂了什么"。 */
  agentInfo(): { available: boolean; preset: string | null; tools: Array<{ family: string; id: string; name: string }>; model: string | null } {
    const agent = this.deps.agent
    return {
      available: agent !== undefined,
      preset: agent === undefined ? null : agent.presetId,
      tools: agent === undefined ? [] : agent.tools.map(row => ({ family: row.family, id: row.id, name: row.name })),
      model: this.deps.model.selection()?.model ?? null,
    }
  }

  /** 需要回放的最近几轮；读失败就当没有历史，不阻断本轮。 */
  private async priorTurns(threadId: string): Promise<Array<{ role: 'user' | 'assistant'; text: string }>> {
    try {
      const history = await readHistory(this.deps.dataDir, threadId, 8)
      return history.turns.flatMap(turn => [
        { role: 'user' as const, text: turn.prompt },
        { role: 'assistant' as const, text: turn.reply },
      ])
    } catch {
      return []
    }
  }

  /** 刷新恢复。 */
  async history(threadId: string, limit?: string): Promise<ChatHistory> {
    if (typeof threadId !== 'string' || threadId === '') throw new DesDesignError('BAD_REQUEST', '缺少 threadId')
    const parsed = limit === undefined ? 50 : Number(limit)
    if (!Number.isInteger(parsed) || parsed <= 0) throw new DesDesignError('BAD_REQUEST', 'limit 必须是正整数')
    try {
      return await readHistory(this.deps.dataDir, threadId, parsed)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.startsWith('BAD_REQUEST')) throw new DesDesignError('BAD_REQUEST', message.slice('BAD_REQUEST:'.length))
      throw new DesDesignError('NOT_FOUND', '对话不存在或已删除')
    }
  }

  /** `/` 允许清单。 */
  async skills(): Promise<SkillOption[]> {
    return listDesignSkills(this.deps.host)
  }
}
