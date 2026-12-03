/**
 * 对话契约（P2）：Client、Host、测试三方共用。
 *
 * 与 HTTP 契约分开：聊天事件的形状变化远比工程 DTO 频繁，单独一个版本号，
 * 避免每次加一种过程行就递增 `CONTRACT_VERSION`。
 */

import type { Actor, Op, ProjectKind } from './contract.js'

/** 聊天事件版本；不兼容变更递增并同步 `docs/API-DATA.md`。 */
export const CHAT_CONTRACT_VERSION = 1 as const

/** 一轮执行中的一个过程项；`kind` 决定折叠区里的分组与颜色。 */
export type ActivityKind = 'context' | 'thinking' | 'tool' | 'status'

export interface ActivityItem {
  id: string
  kind: ActivityKind
  label: string
  detail?: string
  status: 'running' | 'done' | 'error'
  at: number
}

/** 统计只报 Host 真实拿到的数；拿不到就是 null，不由前端估算。 */
export interface TurnStats {
  steps: number
  durationMs: number
  tokensIn: number | null
  tokensOut: number | null
  tokensPerSec: number | null
  cacheHitPercent: number | null
  contextPercent: number | null
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  /** 助手消息所属回合；用户消息为空。 */
  turnId?: string
}

/** 模型给出的计划：只描述，不落盘；落盘要用户点「开始生成」。 */
export interface PlanView {
  kind: ProjectKind
  title: string
  outline: string[]
  ops: Op[]
  /** 计划生成时的模型标签，便于排查。 */
  model: string
}

export interface ChatTurn {
  id: string
  threadId: string
  prompt: string
  reply: string
  activity: ActivityItem[]
  stats: TurnStats
  plan: PlanView | null
  /** 用户主动停止时为 true；已生成的部分仍然保留。 */
  canceled: boolean
  createdAt: number
}

/** `POST /chat/stream` 请求体。 */
export interface ChatRequest {
  threadId?: string
  message: string
  /** `/技能名` 选中的技能；只做提示注入，不改变工具面。 */
  skill?: string
  /** `@绝对路径` 引用；只登记，不读文件内容。 */
  mentions?: string[]
  /** 期望的落点；缺省由模型判断。 */
  intent?: ProjectKind
}

export type ChatStreamEvent =
  | { type: 'run'; item: ActivityItem }
  | { type: 'delta'; text: string }
  | { type: 'plan'; plan: PlanView }
  | { type: 'done'; threadId: string; turn: ChatTurn }
  | { type: 'error'; code: string; message: string; canceled?: boolean }

/** `/skills` 返回项：只列设计相关、且用户可 `/name` 调用的技能。 */
export interface SkillOption {
  name: string
  label: string
  description?: string
  /** 是否允许模型通过 `skill` 工具加载；用户手势不受它限制。 */
  modelInvocable?: boolean
  /** 当前落点的置顶项；缺省表示普通项。 */
  pinned?: boolean
}

/** `/skills` 的完整目录；`complete=false` 表示注册表尚未扫完，客户端应重试。 */
export interface SkillCatalog {
  items: SkillOption[]
  complete: boolean
}

/** 拖入文件落盘结果。 */
export interface ImportedFile {
  name: string
  path: string
  bytes: number
}

export interface ChatHistory {
  threadId: string
  title: string
  messages: ChatMessage[]
  turns: ChatTurn[]
  nextCursor: string | null
}

/** 计划落成工程时的请求体（`POST /projects` 的 `deck` 可选字段）。 */
export interface PlanCommitRequest {
  threadId?: string
  plan: PlanView
  actor?: Actor
}
