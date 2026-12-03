/**
 * `POST /chat/stream` 的 SSE 适配：把业务事件编码成 `data:` 帧。
 *
 * 中止有两条来源：客户端断开（Request.signal）与浏览器主动 abort
 * （ReadableStream.cancel）；两者都收敛到一个 AbortController，
 * 业务层只认这一个信号。
 */

import type { Context } from 'hono'

import type { ChatStreamEvent } from '../../shared/chat-contract.js'
import { readJsonBody } from '../http.js'
import type { ChatService } from '../services/chat.js'
import { encodeEvent, errorEvent } from './sse.js'

/** SSE 注释帧间隔：低于常见 60 s 空闲断开阈值，且不占用业务事件通道。 */
const SSE_KEEPALIVE_MS = 15_000

const SSE_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-store',
  connection: 'keep-alive',
  'x-accel-buffering': 'no',
}

/**
 * 处理一次流式对话请求。
 *
 * @param context - Hono 上下文（请求体为 `ChatRequest`）。
 * @param service - 对话业务层。
 */
async function pump(
  service: ChatService,
  body: unknown,
  signal: AbortSignal,
  emit: (event: ChatStreamEvent) => void,
  close: () => void,
): Promise<void> {
  try {
    await service.stream(body, signal, emit)
  } catch (error) {
    emit(errorEvent(error))
  } finally {
    close()
  }
}

export async function registerChatStream(context: Context, service: ChatService): Promise<Response> {
  const body = await readJsonBody(context.req.raw)
  const abort = new AbortController()
  const requestSignal = context.req.raw.signal
  if (requestSignal.aborted) abort.abort()
  else requestSignal.addEventListener('abort', () => abort.abort(), { once: true })

  const encoder = new TextEncoder()
  let closed = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const keepalive = setInterval(() => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(': keep-alive\n\n'))
        } catch {
          closed = true
        }
      }, SSE_KEEPALIVE_MS)
      const finish = (): void => {
        clearInterval(keepalive)
        closed = true
      }
      const emit = (event: ChatStreamEvent): void => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(encodeEvent(event)))
        } catch {
          // 客户端已断开时 enqueue 必然失败；这里只标记关闭，不再重试。
          finish()
        }
      }
      const close = (): void => {
        if (closed) return
        finish()
        try {
          controller.close()
        } catch {
          // 流已被取消，close 抛错属预期；注释即理由。
        }
      }
      void pump(service, body, abort.signal, emit, close)
    },
    cancel() {
      abort.abort()
    },
  })
  return new Response(stream, { headers: SSE_HEADERS })
}
