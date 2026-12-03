/**
 * 发送端口的对话实现（P17）。
 *
 * 只依赖 `ChatClient` 的三个动作：读历史拿 conversationId、流式发一回合、失败原样带回。
 * 没有"新建会话"这类业务：没有会话时明确报错，由用户先开始一段对话。
 */

import type { ChatClient } from '../conversation/chat-client.js'
import type { AnnotationDispatchPort, DispatchResult } from './ports.js'

/**
 * 用对话客户端装配发送端口。
 *
 * @param chat - 入口注入的会话客户端（与首页/工位共用同一实例）。
 */
export function createChatDispatch(chat: ChatClient): AnnotationDispatchPort {
  return async (brief: string): Promise<DispatchResult> => {
    const message = brief.trim()
    if (message === '') return { ok: false, message: '没有可发送的批注' }
    try {
      const view = await chat.loadHistory()
      if (view.conversationId.trim() === '') return { ok: false, message: '当前没有会话，请先在首页开始一段对话' }
      let failure = ''
      let done = false
      await chat.stream(
        message,
        view.conversationId,
        frame => {
          if (frame.kind === 'error') failure = frame.message
          if (frame.kind === 'done') done = true
        },
        new AbortController().signal,
      )
      if (failure !== '') return { ok: false, message: failure }
      return done ? { ok: true, message: '' } : { ok: false, message: '回合没有完成，请重试' }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }
}
