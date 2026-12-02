/**
 * SSE 帧编码：路由与测试共用，不反向依赖路由模块（避免循环导入）。
 */

import type { ChatStreamEvent } from '../../shared/chat-contract.js'
import { DesDesignError } from '../errors.js'

/** 把事件编码成 `data: <json>\n\n`；序列化失败时降级为固定错误帧。 */
export function encodeEvent(event: ChatStreamEvent): string {
  try {
    return `data: ${JSON.stringify(event)}\n\n`
  } catch {
    return `data: ${JSON.stringify({ type: 'error', code: 'INTERNAL', message: '事件无法序列化' } satisfies ChatStreamEvent)}\n\n`
  }
}

/** 把任意异常转成错误事件；已知错误保留其码。 */
export function errorEvent(error: unknown): ChatStreamEvent {
  const code = error instanceof DesDesignError ? error.code : 'INTERNAL'
  const message = error instanceof Error ? error.message : String(error)
  return { type: 'error', code, message }
}
