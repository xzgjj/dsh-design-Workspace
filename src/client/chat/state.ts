/**
 * 对话状态机（纯函数）。
 *
 * 只做事件归约：不 fetch、不碰 DOM；组件按快照渲染，控制器负责把网络事件喂进来。
 */

import type {
  ActivityItem,
  ChatMessage,
  ChatStreamEvent,
  ChatTurn,
  PlanView,
  SkillOption,
  TurnStats,
} from '../../shared/chat-contract.js'

export type ChatView = 'chat' | 'trace' | 'stats'

export interface ChatState {
  threadId: string | null
  started: boolean
  streaming: boolean
  messages: ChatMessage[]
  draft: string
  activity: ActivityItem[]
  plan: PlanView | null
  stats: TurnStats | null
  turns: ChatTurn[]
  error: { code: string; message: string } | null
  /** 中性提示（如用户主动停止），不按错误样式渲染。 */
  notice: string | null
  /** 当前正在生成的助手草稿。 */
  live: string
  view: ChatView
  skills: SkillOption[]
  skillMenuOpen: boolean
  /** 已导入文件的绝对路径（`@` 引用）。 */
  imports: string[]
}

export function initialChat(): ChatState {
  return {
    threadId: null,
    started: false,
    streaming: false,
    messages: [],
    draft: '',
    activity: [],
    plan: null,
    stats: null,
    turns: [],
    error: null,
    notice: null,
    live: '',
    view: 'chat',
    skills: [],
    skillMenuOpen: false,
    imports: [],
  }
}

let counter = 0
function nextId(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}`
}

/** 用户点发送：立即进入对话态，追加用户消息。 */
export function beginTurn(state: ChatState, text: string): ChatState {
  return {
    ...state,
    started: true,
    streaming: true,
    draft: '',
    error: null,
    notice: null,
    live: '',
    activity: [],
    plan: null,
    skills: state.skills,
    messages: [...state.messages, { id: nextId('u'), role: 'user', text, at: Date.now() }],
  }
}

/** 归约一条 SSE 事件。 */
export function applyChatEvent(state: ChatState, event: ChatStreamEvent): ChatState {
  if (event.type === 'run') {
    return { ...state, activity: mergeActivity(state.activity, event.item) }
  }
  if (event.type === 'delta') {
    return { ...state, live: state.live + event.text }
  }
  if (event.type === 'plan') {
    return { ...state, plan: event.plan }
  }
  if (event.type === 'error') {
    return { ...state, streaming: false, error: { code: event.code, message: event.message } }
  }
  const turn = event.turn
  return {
    ...state,
    threadId: event.threadId,
    streaming: false,
    live: '',
    notice: turn.canceled ? '已停止，保留已生成内容' : null,
    stats: turn.stats,
    plan: turn.plan ?? state.plan,
    activity: turn.activity,
    turns: [...state.turns, turn],
    messages: [...state.messages, { id: `${turn.id}-a`, role: 'assistant', text: turn.reply, at: turn.createdAt, turnId: turn.id }],
  }
}

function mergeActivity(list: ActivityItem[], item: ActivityItem): ActivityItem[] {
  const index = list.findIndex(row => row.id === item.id)
  if (index < 0) return [...list, item]
  const next = [...list]
  next[index] = item
  return next
}

/** 流式中止后把已生成文本收成一条消息；不产生半截轮次记录。 */
export function settleCanceled(state: ChatState): ChatState {
  const text = state.live.trim()
  return {
    ...state,
    streaming: false,
    live: '',
    messages: text === '' ? state.messages : [...state.messages, { id: nextId('a'), role: 'assistant', text, at: Date.now() }],
    error: { code: 'CANCELED', message: '已停止，保留已生成内容' },
  }
}

/** 刷新恢复：把历史轮次摊平成消息与统计。 */
export function hydrateChat(state: ChatState, payload: { threadId: string; title: string; messages: ChatMessage[]; turns: ChatTurn[] }): ChatState {
  const last = payload.turns.at(-1)
  return {
    ...state,
    threadId: payload.threadId,
    started: payload.messages.length > 0,
    streaming: false,
    messages: payload.messages,
    turns: payload.turns,
    activity: last?.activity ?? [],
    plan: last?.plan ?? null,
    stats: last?.stats ?? null,
    live: '',
    error: null,
    notice: null,
  }
}

/** 设置抽屉里的开关与视图切换都走同一个纯函数，避免状态散在组件里。 */
export function withView(state: ChatState, view: ChatView): ChatState {
  return { ...state, view }
}

export function withDraft(state: ChatState, draft: string): ChatState {
  return { ...state, draft }
}

export function withSkills(state: ChatState, skills: SkillOption[]): ChatState {
  return { ...state, skills }
}

export function withSkillMenu(state: ChatState, open: boolean): ChatState {
  return { ...state, skillMenuOpen: open }
}

export function withImport(state: ChatState, path: string): ChatState {
  const mention = path.includes(' ') ? `@"${path}"` : `@${path}`
  return {
    ...state,
    imports: [...state.imports, path],
    draft: state.draft === '' ? `${mention} ` : `${state.draft.replace(/\s*$/, '')} ${mention} `,
  }
}
