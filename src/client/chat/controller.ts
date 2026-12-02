/**
 * 对话控制器：把 fetch / SSE / 中止收敛到一处。
 *
 * 组件只读 `store.chat`，所有写都经这里；这样"发送失败"不会再散落成
 * 三个组件的本地 state。
 */

import type { ChatMessage, ChatStreamEvent, ChatTurn } from '../../shared/chat-contract.js'
import type { PanelStore } from '../store.js'
import type { FetchLike } from '../types.js'
import {
  applyChatEvent,
  beginTurn,
  hydrateChat,
  initialChat,
  settleCanceled,
  withDraft,
  withImport,
  withSkillMenu,
  withSkills,
  withView,
  type ChatState,
  type ChatView,
} from './state.js'
import { readChatStream } from './stream.js'

const API = '/des-design/api'
const THREAD_KEY = 'des-design.thread'

function readStoredThread(): string | null {
 try {
  const value = globalThis.localStorage?.getItem(THREAD_KEY)
  return typeof value === 'string' && /^thr-[0-9a-f]{8,32}$/.test(value) ? value : null
 } catch {
  return null
 }
}

function rememberThread(threadId: string): void {
 try {
  globalThis.localStorage?.setItem(THREAD_KEY, threadId)
 } catch {
  // 隐私模式或测试桩没有 localStorage：本轮照常，刷新后从新对话开始。
 }
}

/** 清空对话时同时忘掉恢复点；由设置抽屉调用。 */
export function forgetThread(): void {
 try {
  globalThis.localStorage?.removeItem(THREAD_KEY)
 } catch {
  // 同上：存储不可用不影响清空当前视图。
 }
}

export interface ChatClient {
  send(): Promise<void>
  stop(): void
  commitPlan(): Promise<void>
  setDraft(value: string): void
  setView(view: ChatView): void
  toggleSkillMenu(open?: boolean): void
  loadSkills(): Promise<void>
  loadHistory(threadId: string): Promise<void>
  importFiles(files: ArrayLike<File>): Promise<void>
}

/** 从消息里抽 `@path` / `@"path with space"`；只登记，不读内容。 */
function extractMentions(text: string): string[] {
  const mentions: string[] = []
  const pattern = /@(?:"([^"]+)"|(\S+))/g
  let match = pattern.exec(text)
  while (match !== null) {
    const value = match[1] ?? match[2]
    if (value !== undefined && value !== '') mentions.push(value)
    match = pattern.exec(text)
  }
  return mentions.slice(0, 20)
}

/** 从 `/技能名` 里取技能；只在开头生效。 */
export function extractSkill(text: string): string | undefined {
  const match = /^\s*\/([\w.-]+)\s/.exec(text)
  return match?.[1]
}

function errorOf(payload: unknown): { code: string; message: string } {
  const body = payload as { error?: { code?: string; message?: string } } | null
  return {
    code: typeof body?.error?.code === 'string' ? body.error.code : 'INTERNAL',
    message: typeof body?.error?.message === 'string' ? body.error.message : '请求失败',
  }
}

async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index] as number)
  return btoa(binary)
}

/**
 * 创建对话控制器。
 *
 * @param deps - fetch、状态仓。
 */
export function createChatClient(deps: { fetchImpl: FetchLike; store: PanelStore }): ChatClient {
  let abort: AbortController | null = null

  const patch = (next: ChatState): void => {
    deps.store.setChat(next)
  }

  const current = (): ChatState => deps.store.get().chat

  const fail = (error: { code: string; message: string }): void => {
    patch({ ...current(), streaming: false, error })
  }

  const send = async (): Promise<void> => {
    const state = current()
    const text = state.draft.trim()
    if (text === '' || state.streaming) return
    const next = beginTurn(state, state.draft)
    patch(next)
    abort = new AbortController()
    const skill = extractSkill(text)
    const mentions = extractMentions(text)
    try {
      const response = await deps.fetchImpl(`${API}/chat/stream`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ threadId: state.threadId ?? undefined, message: text, ...(skill === undefined ? {} : { skill }), ...(mentions.length === 0 ? {} : { mentions }) }),
        signal: abort.signal,
      })
      if (!response.ok) {
        fail(errorOf(await response.json()))
        return
      }
      await readChatStream(response, (event: ChatStreamEvent) => {
        patch(applyChatEvent(current(), event))
        if (event.type === 'done') rememberThread(event.threadId)
      })
      if (current().streaming) patch(settleCanceled(current()))
    } catch (error) {
      if (abort?.signal.aborted === true) {
        patch(settleCanceled(current()))
      } else {
        fail({ code: 'PROVIDER_ERROR', message: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      abort = null
    }
  }

  const stop = (): void => {
    abort?.abort()
  }

  const client: ChatClient = {
    send,
    stop,
    async commitPlan() {
      const plan = current().plan
      if (plan === null) return
      const aspect = plan.kind === 'card' ? '4:5' : '16:9'
      const slides = plan.outline.map((title, index) => ({
        id: `s${index + 1}`,
        layout: index === 0 ? (plan.kind === 'ppt' ? 'cover' : plan.kind === 'page' ? 'hero' : plan.kind) : plan.kind === 'text' ? 'body' : plan.kind === 'page' ? 'section' : 'content',
        title,
      }))
      const deck = { title: plan.title, language: 'zh-CN', theme: 'default', aspect, slides }
      try {
        const response = await deps.fetchImpl(`${API}/projects`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind: plan.kind, title: plan.title, source: 'example', deck }),
        })
        if (!response.ok) {
          fail(errorOf(await response.json()))
          return
        }
        const body = (await response.json()) as { data?: { meta?: { id?: string } } }
        const id = body.data?.meta?.id
        patch({ ...current(), plan: null, error: null })
        deps.store.loadWorks()
        deps.store.setPage(plan.kind)
        if (typeof id === 'string') deps.store.setSelectedProject(id)
      } catch (error) {
        fail({ code: 'INTERNAL', message: error instanceof Error ? error.message : String(error) })
      }
    },
    setDraft(value) {
      const next = withDraft(current(), value)
      // 输入 `/` 且还没打空格时才弹菜单；写完技能名或普通文字自动收起。
      patch(withSkillMenu(next, /^\s*\/[^\s]*$/.test(value)))
    },
    setView: view => patch(withView(current(), view)),
    toggleSkillMenu: open => patch(withSkillMenu(current(), open ?? !current().skillMenuOpen)),
    async loadSkills() {
      try {
        const response = await deps.fetchImpl(`${API}/skills`, { cache: 'no-store' })
        if (!response.ok) return
        const body = (await response.json()) as { data?: { items?: unknown } }
        const items = Array.isArray(body.data?.items) ? (body.data.items as ChatState['skills']) : []
        patch(withSkills(current(), items))
      } catch {
        // 技能清单是增强：读不到就空菜单，不阻断发送。
      }
    },
    async loadHistory(threadId) {
      try {
        const response = await deps.fetchImpl(`${API}/chat/history?threadId=${encodeURIComponent(threadId)}`, { cache: 'no-store' })
        if (!response.ok) return
        const body = (await response.json()) as { data?: { threadId: string; title: string; messages: ChatMessage[]; turns: ChatTurn[] } }
        if (body.data !== undefined) patch(hydrateChat(current(), body.data))
      } catch {
        // 刷新恢复失败时保留当前视图，用户可以继续新对话。
      }
    },
    async importFiles(files) {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]
        if (file === undefined) continue
        try {
          const base64 = await fileToBase64(file)
          const response = await deps.fetchImpl(`${API}/files/import`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: file.name, base64 }),
          })
          if (!response.ok) continue
          const body = (await response.json()) as { data?: { path?: string } }
          if (typeof body.data?.path === 'string') patch(withImport(current(), body.data.path))
        } catch {
          // 单个文件失败不阻断同批其他文件（SPEC-P2 C10）。
        }
      }
    },
  }
  const savedThread = readStoredThread()
  if (savedThread !== null) void client.loadHistory(savedThread)
  return client
}

/** 测试与入口都从空状态开始；导出便于断言初值。 */
export const emptyChat = initialChat
