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
  SkillCatalog,
} from '../../shared/chat-contract.js'
import type { ProjectKind } from '../../shared/contract.js'
import { isRecord } from '../../shared/guards.js'
import { DesDesignError } from '../errors.js'
import { runDesignChat, type ModelDeps, type ChatOutcome } from '../conversation/model-chat.js'
import { listDesignSkills } from '../conversation/skills.js'
import { appendTurn, ensureThread, readHistory } from '../conversation/thread-store.js'
import type { TraceRecorder } from '../trace/recorder.js'

const KINDS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']
const MAX_MESSAGE = 8000

export interface ChatServiceDeps {
  dataDir: string
  model: ModelDeps
  host: { get(name: string): unknown }
  /** 把会话 id 解析成工作目录；没有会话或未指定工作区时返回 undefined。 */
  cwdOf?: (conversationId: string) => Promise<string | undefined>
  /** 旁路追踪；缺省关闭，不影响对话主链路。 */
  trace?: TraceRecorder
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
   * 只走裸模型：Agent 回合由 rea 的 `runAgentTurn` 承担（SPEC-P6 F6），
   * 这个端点不再各自实现事件投影与看门狗。
   *
   * @param body - `POST /chat/stream` 请求体。
   * @param signal - 客户端断开时中止。
   * @param emit - 事件出口；实现方负责编码与背压失败后的静默。
   */
  async stream(body: unknown, signal: AbortSignal, emit: EventSink): Promise<void> {
    const request = validateRequest(body)
    // 先判能力再建线程：没有模型时不留空线程，刷新列表里就不会出现"点进去什么都没有"。
    if (this.deps.model.llm === undefined || this.deps.model.selection() === null) {
      throw new DesDesignError('NO_MODEL', '宿主没有可用的默认模型，请先在设置里选择模型')
    }
    const thread = await ensureThread(this.deps.dataDir, request.threadId, request.message)
    const items: ActivityItem[] = []
    // 所有出口都过这一层：活动行与 SSE 事件同源，落库与界面不会两套叙事。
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
    push('status', '模型生成中', this.deps.model.selection()?.model)

    let outcome: Pick<ChatOutcome, 'reply' | 'plan' | 'stats' | 'canceled'>
    try {
      outcome = await runDesignChat({ ...this.deps.model, trace: this.deps.trace }, request, { signal, onDelta: text => send({ type: 'delta', text }) })
    } catch (error) {
      const known = error instanceof DesDesignError
      const code = known ? error.code : 'INTERNAL'
      // 自有错误的文案是作者写的静态句子；未知异常可能带绝对路径或引擎原文，只回通用文案。
      const message = known ? error.message : '对话执行失败，请重试'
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

  /**
   * 裸模型回合不可取消（请求由客户端 abort 收口）；保留签名让路由无需分支。
   *
   * @param threadId - 线程 id；这里只校验形状。
   * @returns 恒为 false，表示没有可停的 Agent 回合。
   */
  cancel(_threadId: string): boolean {
    return false
  }

  /**
   * 模型助手页要展示的"我到底挂了什么"。
   *
   * Agent 能力改由 rea 的 `/rea/api/*` 提供（SPEC-P6 F6），这里只报裸模型那半边。
   *
   * @returns `available=false` + 当前模型名；工具面不再由本端点拥有。
   */
  agentInfo(): { available: boolean; preset: string | null; tools: Array<{ family: string; id: string; name: string }>; model: string | null } {
    return {
      available: false,
      preset: null,
      tools: [],
      model: this.deps.model.selection()?.model ?? null,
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

  /**
   * `/` 设计技能目录。
   *
   * @param options - `conversationId` 用于解析会话工作目录；`cwd` 为显式覆盖；
   *   `station` 为当前落点（page/ppt/card/text），用于把本工位的技能置顶。
   */
  async skills(options: { conversationId?: string; cwd?: string; station?: string } = {}): Promise<SkillCatalog> {
    const conversationId = options.conversationId
    let cwd = options.cwd
    if (cwd === undefined && conversationId !== undefined && conversationId !== '') {
      cwd = await this.deps.cwdOf?.(conversationId).catch(() => undefined)
    }
    return listDesignSkills(this.deps.host, {
      ...(cwd === undefined ? {} : { cwd }),
      ...(options.station === undefined ? {} : { station: options.station }),
    })
  }
}
