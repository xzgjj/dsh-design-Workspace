/**
 * SSE 回包：注释保活 + 取消收尾。
 *
 * 单独成文件的原因：`rea-mount.ts` 已经接近文件长度门禁，而且“怎么把一条流安全地
 * 交出去”与“怎么把路由转发给 vendor”是两件事，分开放更好读、也更好测。
 */

/** SSE 空闲保活间隔：思考一步、跑一条命令都可能超过 30s 没有业务帧。 */
export const KEEP_ALIVE_MS = 15_000

/**
 * 给业务帧插注释保活。
 *
 * 长工具回合里几十秒没有业务帧，代理或宿主会按空闲掐断连接，客户端就永远等不到
 * `done`——表现正是“多轮对话卡住、无反馈”。注释帧不属于任何事件，客户端解析层
 * 天然忽略（`sse.ts` 只认 `event:` + `data:`）。
 *
 * @param frames - vendor 产出的 SSE 文本帧。
 * @param signal - 请求取消信号。
 * @param intervalMs - 心跳间隔。
 */
export async function* withHeartbeat(frames: AsyncIterable<string>, signal: AbortSignal, intervalMs = KEEP_ALIVE_MS): AsyncIterable<string> {
  if (signal.aborted) return
  const iterator = frames[Symbol.asyncIterator]()
  let pending = iterator.next()
  const aborted = new Promise<'abort'>(resolve => {
    signal.addEventListener('abort', () => resolve('abort'), { once: true })
  })
  try {
    while (true) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const beat = new Promise<'beat'>(resolve => {
        timer = setTimeout(() => resolve('beat'), intervalMs)
      })
      const outcome = await Promise.race([
        pending.then(value => ({ kind: 'next' as const, value })),
        beat.then(value => ({ kind: value })),
        aborted.then(value => ({ kind: value })),
      ])
      if (timer !== undefined) clearTimeout(timer)
      if (outcome.kind === 'abort') return
      if (outcome.kind === 'beat') {
        yield ': keep-alive\n\n'
        continue
      }
      if (outcome.value.done === true) return
      pending = iterator.next()
      yield outcome.value.value
    }
  } finally {
    await iterator.return?.(undefined)
  }
}

/**
 * 把文本帧包成 `text/event-stream` 响应。
 *
 * @param frames - 业务帧。
 * @param transport - 传输取消控制器；只停 SSE，不取消服务端回合。
 */
export function sseResponse(frames: AsyncIterable<string>, transport: AbortController): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(inner) {
      try {
        for await (const frame of withHeartbeat(frames, transport.signal)) {
          if (transport.signal.aborted) break
          inner.enqueue(encoder.encode(frame))
        }
      } catch {
        // 客户端断开后 enqueue 会抛；连接已由 cancel() 关闭，这里只需收尾。
      } finally {
        try {
          inner.close()
        } catch {
          // 已取消的流不能再 close。
        }
      }
    },
    cancel() {
      transport.abort()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}
