/**
 * 对话服务的最小客户端（只走我们自己的 `/des-design/api/rea/*` 网关）。
 *
 * 三个动作就是界面需要的全部：读历史、发一回合（流式）、取消当前回合。
 * 网关再往下才转成宿主 agent 的协议，界面不关心那一层。
 */

import { normalizeDialogue, type DialogueView, type StreamFrame } from '../../shared/chat-view.js'
import { readPrefs } from '../design-prefs.js'
import { feedSse } from './sse.js'
import type { FetchLike } from '../types.js'
import { REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

export interface ChatClient {
  /** 读指定会话或宿主当前会话；没有会话时宿主会新建一个并返回它。 */
  loadHistory(conversationId?: string): Promise<DialogueView>
  /** 新建一条空会话，供互相隔离的工位使用；给了 workspace 就绑定到该绝对目录。 */
  createConversation(workspace?: string): Promise<DialogueView>
  /** 发一回合，帧逐条回调；返回时的 Promise 只表示连接结束，不代表成功。 */
  stream(message: string, conversationId: string, onFrame: (frame: StreamFrame) => void, signal: AbortSignal): Promise<void>
  /** 请求宿主停止当前回合；失败不抛，交给界面显示离线态。 */
  cancel(conversationId: string): Promise<boolean>
}

/**
 * 创建对话客户端。
 *
 * @param deps.fetchImpl - 宿主或测试注入的 fetch。
 */
export function createChatClient(deps: { fetchImpl: FetchLike }): ChatClient {
  const loadHistory = async (conversationId?: string): Promise<DialogueView> => {
    const query = conversationId === undefined || conversationId === ''
      ? ''
      : `?conversation=${encodeURIComponent(conversationId)}`
    const response = await deps.fetchImpl(`${PREFIX}/chat/history${query}`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`history ${response.status}`)
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('history payload is not ok')
    return normalizeDialogue(payload.data)
  }

  const createConversation = async (workspace?: string): Promise<DialogueView> => {
    const response = await deps.fetchImpl(`${PREFIX}/chat/history`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(workspace === undefined || workspace === '' ? {} : { workspace }),
    })
    if (!response.ok) throw new Error(`history ${response.status}`)
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('history payload is not ok')
    return normalizeDialogue(payload.data)
  }

  const stream = async (
    message: string,
    conversationId: string,
    onFrame: (frame: StreamFrame) => void,
    signal: AbortSignal,
  ): Promise<void> => {
    // 模型路由与思考档随每回合下发；未选就交给宿主默认。
    const prefs = readPrefs()
    const route = prefs.modelRoute
    const response = await deps.fetchImpl(`${PREFIX}/chat/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message,
        conversationId,
        ...(route === null ? {} : { model: route }),
        ...(prefs.reasoningEffort === null ? {} : { reasoningEffort: prefs.reasoningEffort }),
      }),
      signal,
    })
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null
      onFrame({ kind: 'error', code: body?.error?.code ?? `HTTP_${response.status}`, message: body?.error?.message ?? `请求失败 (${response.status})` })
      return
    }
    const reader = response.body?.getReader()
    if (reader === undefined) {
      onFrame({ kind: 'error', code: 'NO_BODY', message: '对话流没有响应体' })
      return
    }
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value ?? new Uint8Array(), { stream: true })
      const parsed = feedSse(buffer)
      buffer = parsed.rest
      for (const frame of parsed.frames) onFrame(frame)
    }
    const tail = feedSse(`${buffer}\n\n`)
    for (const frame of tail.frames) onFrame(frame)
  }

  const cancel = async (conversationId: string): Promise<boolean> => {
    try {
      const response = await deps.fetchImpl(`${PREFIX}/chat/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversationId }),
      })
      return response.ok
    } catch {
      // 取消是尽力而为：网络断开时不必再区分"没取消"和"没连上"。
      return false
    }
  }

  return { loadHistory, createConversation, stream, cancel }
}
