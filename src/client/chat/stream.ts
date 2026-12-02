/**
 * SSE 读取：逐块解析 `data:` 帧。
 *
 * 两种运行形态：
 * - 真实浏览器：`response.body` 是 ReadableStream，边读边分发；
 * - 测试/降级：没有 body 时退回 `response.text()`，一次性分发（顺序仍一致）。
 */

import type { ChatStreamEvent } from '../../shared/chat-contract.js'

export type FetchResponseLike = {
  ok: boolean
  status: number
  body?: { getReader?(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null
  text?(): Promise<string>
  json?(): Promise<unknown>
}

/** 从一段文本里取出完整事件；返回未闭合的尾巴留给下一次。 */
function parseChunk(buffer: string): { events: ChatStreamEvent[]; rest: string } {
  const events: ChatStreamEvent[] = []
  const parts = buffer.split('\n\n')
  const rest = parts.pop() ?? ''
  for (const part of parts) {
    const line = part.split('\n').find(item => item.startsWith('data: '))
    if (line === undefined) continue
    try {
      const parsed = JSON.parse(line.slice(6)) as ChatStreamEvent
      if (typeof parsed === 'object' && parsed !== null && typeof parsed.type === 'string') events.push(parsed)
    } catch {
      // 单帧损坏只丢这一帧；下一帧仍可解析，不整条流报错。
    }
  }
  return { events, rest }
}

/**
 * 逐事件读取。
 *
 * @param response - fetch 响应。
 * @param onEvent - 每个事件回调；抛出即停止读取。
 */
export async function readChatStream(response: FetchResponseLike, onEvent: (event: ChatStreamEvent) => void): Promise<void> {
  const reader = response.body?.getReader?.()
  if (reader === undefined) {
    const text = await response.text?.() ?? ''
    for (const event of parseChunk(`${text}\n\n`).events) onEvent(event)
    return
  }
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    buffer += decoder.decode(chunk.value ?? new Uint8Array(), { stream: true })
    const parsed = parseChunk(buffer)
    buffer = parsed.rest
    for (const event of parsed.events) onEvent(event)
  }
  buffer += decoder.decode()
  for (const event of parseChunk(`${buffer}\n\n`).events) onEvent(event)
}
