/**
 * 对话视图契约（dialogue view contract）。
 *
 * 我们自己的界面只吃这里的形状，不 import vendor 的类型：
 * 宿主 agent 每升一版，`StoredTurn` / `RunEvent` 都可能加字段或改语义，
 * 而界面需要的东西是稳定的——一回合的文本、轨迹、统计。
 *
 * 转换函数一律按 `unknown` 收窄并给默认值：宿主字段缺失、改名、变类型时，
 * 界面降级而不是白屏。字段名变化只在本文件里改一次。
 */

/** 一回合的角色。 */
export type TurnRole = 'user' | 'assistant'

/** 一次工具调用（轨迹页的单行）。 */
export interface TraceView {
  callId: string
  name: string
  args: string
  result: string | null
  ok: boolean | null
}

/** 模型输入项（轨迹页的"上下文注入"）。 */
export interface ContextView {
  label: string
  detail: string | null
}

/** 会话累计账目（统计页）。 */
export interface StatsView {
  turns: number
  steps: number
  toolCalls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  contextPercent: number | null
  durationMs: number
  tokensPerSecond: number
}

/** 一回合的展示数据。 */
export interface TurnView {
  id: string
  role: TurnRole
  text: string
  at: number
  model: string | null
  context: ContextView[]
  trace: TraceView[]
  stats: StatsView | null
}

/** 会话切换后的一次完整快照。 */
export interface DialogueView {
  conversationId: string
  title: string
  turns: TurnView[]
}

/** 流式帧：只有这五种，界面据此更新。 */
export type StreamFrame =
  | { kind: 'delta'; text: string }
  | { kind: 'run'; event: RunEventView }
  | { kind: 'done'; reply: string; stats: StatsView | null; turn: TurnView | null }
  | { kind: 'error'; code: string; message: string }

/** 运行事件：轨迹页按顺序追加，`at` 是时间轴。 */
export type RunEventView =
  | { type: 'turn'; turn: number; phase: 'start' | 'end'; at: number }
  | { type: 'step'; turn: number; step: number; phase: 'start' | 'end'; at: number }
  | { type: 'tool'; callId: string; name: string; phase: 'call' | 'result'; args: string; result: string | null; ok: boolean | null; at: number }
  | { type: 'context'; label: string; detail: string | null; at: number }
  | { type: 'thinking'; turn: number; step: number; text: string; at: number }
  | { type: 'stats'; stats: StatsView; at: number }

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function orNullNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 宿主统计 → 视图统计；字段缺失按 0，百分比缺失按 null。 */
export function normalizeStats(value: unknown): StatsView | null {
  const source = record(value)
  if (Object.keys(source).length === 0) return null
  return {
    turns: count(source.turns),
    steps: count(source.steps),
    toolCalls: count(source.toolCalls),
    inputTokens: count(source.inputTokens),
    outputTokens: count(source.outputTokens),
    cacheReadTokens: count(source.cacheReadTokens),
    contextPercent: orNullNumber(source.contextPercent),
    durationMs: count(source.durationMs),
    tokensPerSecond: count(source.tokensPerSecond),
  }
}

function normalizeTrace(value: unknown): TraceView[] {
  if (!Array.isArray(value)) return []
  return value.map((item, index) => {
    const source = record(item)
    return {
      callId: text(source.callId, `call-${index}`),
      name: text(source.name, 'tool'),
      args: typeof source.arguments === 'string' ? source.arguments : JSON.stringify(source.arguments ?? ''),
      result: typeof source.result === 'string' ? source.result : null,
      ok: typeof source.ok === 'boolean' ? source.ok : null,
    }
  })
}

function normalizeContext(value: unknown): ContextView[] {
  if (!Array.isArray(value)) return []
  return value.map(item => {
    const source = record(item)
    return {
      label: text(source.label, 'context'),
      detail: typeof source.detail === 'string' ? source.detail : null,
    }
  })
}

/** 一回合原始对象 → 视图；缺 id 时用 `at` 兜底，保证 React key 稳定。 */
export function normalizeTurn(value: unknown, index = 0): TurnView {
  const source = record(value)
  const role: TurnRole = source.role === 'user' ? 'user' : 'assistant'
  const at = count(source.at)
  return {
    id: text(source.id, `turn-${at || index}-${role}`),
    role,
    text: text(source.text),
    at,
    model: typeof source.model === 'string' ? source.model : null,
    context: normalizeContext(source.context),
    trace: normalizeTrace(source.trace),
    stats: normalizeStats(source.stats),
  }
}

/** 历史接口 → 视图；`conversations` 等列表字段不是对话页需要的，直接丢弃。 */
export function normalizeDialogue(value: unknown): DialogueView {
  const source = record(value)
  const turns = Array.isArray(source.turns) ? source.turns.map((turn, index) => normalizeTurn(turn, index)) : []
  return {
    conversationId: text(source.conversationId),
    title: text(source.title, '新对话'),
    turns,
  }
}

/** 运行事件 → 视图；未知类型直接丢弃（不影响已渲染内容）。 */
/** 运行事件的逐类转换；每个 case 一个纯函数，主函数只查表。 */
type EventSource = Record<string, unknown>

function turnEvent(source: EventSource, at: number): RunEventView {
  return { type: 'turn', turn: count(source.turn), phase: source.phase === 'end' ? 'end' : 'start', at }
}

function stepEvent(source: EventSource, at: number): RunEventView {
  return { type: 'step', turn: count(source.turn), step: count(source.step), phase: source.phase === 'end' ? 'end' : 'start', at }
}

function toolEvent(source: EventSource, at: number): RunEventView {
  return {
    type: 'tool',
    callId: text(source.callId, `call-${at}`),
    name: text(source.name, 'tool'),
    phase: source.phase === 'result' ? 'result' : 'call',
    args: text(source.arguments),
    result: typeof source.result === 'string' ? source.result : null,
    ok: typeof source.ok === 'boolean' ? source.ok : null,
    at,
  }
}

function contextEvent(source: EventSource, at: number): RunEventView | null {
  const first = normalizeContext(source.items)[0]
  return first === undefined ? null : { type: 'context', label: first.label, detail: first.detail, at }
}

function thinkingEvent(source: EventSource, at: number): RunEventView {
  return { type: 'thinking', turn: count(source.turn), step: count(source.step), text: text(source.text), at }
}

function statsEvent(source: EventSource, at: number): RunEventView | null {
  const stats = normalizeStats(source.stats)
  return stats === null ? null : { type: 'stats', stats, at }
}

const RUN_EVENT_BUILDERS: Record<string, (source: EventSource, at: number) => RunEventView | null> = {
  turn: turnEvent,
  step: stepEvent,
  tool: toolEvent,
  context: contextEvent,
  thinking: thinkingEvent,
  stats: statsEvent,
}

export function normalizeRunEvent(value: unknown): RunEventView | null {
  const source = record(value)
  const build = RUN_EVENT_BUILDERS[String(source.type)]
  return build === undefined ? null : build(source, count(source.at))
}

/** 完成帧 → 视图：回复文本 + 统计 + 可选回合并。 */
export function normalizeDone(value: unknown): Extract<StreamFrame, { kind: 'done' }> {
  const source = record(value)
  const turns = Array.isArray(source.turns) ? source.turns : []
  const last = turns.length > 0 ? normalizeTurn(turns[turns.length - 1], turns.length - 1) : null
  return {
    kind: 'done',
    reply: text(source.reply),
    stats: normalizeStats(source.stats),
    turn: last,
  }
}

/** 错误帧 → 视图；缺码时统一 `INTERNAL`，保证界面有稳定文案。 */
export function normalizeError(value: unknown): Extract<StreamFrame, { kind: 'error' }> {
  const source = record(value)
  return {
    kind: 'error',
    code: text(source.code, 'INTERNAL'),
    message: text(source.message, '对话失败'),
  }
}
