/**
 * 唯一传输层：只用宿主 `webServer` 的 prefix 路由。
 *
 * `connection.fetch` 只接受 `/api/<endpoint>` 形式的 **exact** 路由，一条路由
 * 对应一个完整路径，不能挂前缀，也不能匹配子路径；本插件 API 是
 * `/des-design/api/*` 前缀路由，注册必然触发
 * `connection: invalid exact Fetch route "/des-design/api"`。
 * 因此这里不再尝试 `connection.fetch`，避免用错语义。
 *
 * 信任栅栏不在这里偷懒：`webServer` 通道必须校验回环 Host。
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

import { DesDesignError } from './errors.js'
import { jsonError, jsonFail } from './http.js'
import { isTrustedWebRequest } from './request-trust.js'
import { runDisposers } from '../shared/dispose.js'

/**
 * 请求体上限。
 *
 * 与 `IMPORT_LIMIT_BYTES` 对齐（单文件 64 MiB）；本地桌面单进程使用，
 * 超过上限直接 413，不做流式落盘（P5 若需要再改成分块上传）。
 */
export const BODY_LIMIT_BYTES = 64 * 1024 * 1024

export interface WebRoute {
  kind: 'prefix' | 'exact' | 'fallback'
  path: string
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
}

export interface TransportHost {
  webServer?: { register(route: WebRoute): () => void }
}

export interface RegisterOptions {
  /** 路由前缀，例如 `/des-design/api`。 */
  prefix: string
  handler: (request: Request) => Promise<Response>
}

type BodyRead = { kind: 'none' } | { kind: 'bytes'; value: ArrayBuffer } | { kind: 'too-large' }

function headerPairs(req: IncomingMessage): Headers {
  const headers = new Headers()
  const raw = req.rawHeaders
  for (let index = 0; index + 1 < raw.length; index += 2) {
    const name = raw[index]
    const value = raw[index + 1]
    if (name !== undefined && value !== undefined) headers.append(name, value)
  }
  return headers
}

function contentLength(req: IncomingMessage): number {
  const value = req.headers['content-length']
  const parsed = typeof value === 'string' ? Number(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : 0
}

async function readBody(req: IncomingMessage, limit: number): Promise<BodyRead> {
  if (req.method === 'GET' || req.method === 'HEAD') return { kind: 'none' }
  if (contentLength(req) > limit) return { kind: 'too-large' }
  const chunks: Uint8Array[] = []
  let total = 0
  for await (const chunk of req) {
    const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk as ArrayBuffer)
    total += bytes.byteLength
    if (total > limit) return { kind: 'too-large' }
    chunks.push(bytes)
  }
  const merged = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)))
  const bytes = new Uint8Array(merged.byteLength)
  bytes.set(merged)
  return { kind: 'bytes', value: bytes.buffer }
}

function buildRequest(req: IncomingMessage, body: BodyRead, signal: AbortSignal): Request {
  const host = typeof req.headers.host === 'string' ? req.headers.host : '127.0.0.1'
  const url = new URL(req.url ?? '/', `http://${host}`)
  const init: RequestInit = { method: req.method ?? 'GET', headers: headerPairs(req), signal }
  if (body.kind === 'bytes') init.body = body.value
  return new Request(url, init)
}

function writeTooLarge(res: ServerResponse, req: IncomingMessage): void {
  const envelope = { ok: false, error: { code: 'PAYLOAD_TOO_LARGE', message: `请求体超过 ${BODY_LIMIT_BYTES} 字节` } }
  res.statusCode = 413
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('connection', 'close')
  res.end(JSON.stringify(envelope))
  // 先把 413 发出去再排空剩余请求体，否则客户端只看得到 ECONNRESET。
  req.resume()
}

async function writeResponse(res: ServerResponse, response: Response, req: IncomingMessage): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  const streaming = response.headers.get('content-type')?.includes('text/event-stream') === true && response.body !== null
  if (streaming) {
    // SSE 必须逐块 flush；一次性 arrayBuffer 会把"流式"变成"等完再发"。
    res.setHeader('cache-control', 'no-store')
    res.flushHeaders?.()
    const reader = (response.body as ReadableStream<Uint8Array>).getReader()
    // 断线只能看响应侧：`req` 的 'close' 在请求体读完后就会触发，用它当断线信号
    // 会把正常的 POST 流当成"客户端已走"（见 `createNodeHandler` 的注释）。
    const onClose = (): void => {
      if (!res.writableEnded) void reader.cancel().catch(() => undefined)
    }
    res.once('close', onClose)
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        if (chunk.value !== undefined) res.write(Buffer.from(chunk.value))
      }
      res.end()
    } catch {
      // 客户端已断开（EPIPE/ERR_STREAM_DESTROYED）：结束本地响应即可，SSE 无信封可回。
      res.end()
    } finally {
      res.off('close', onClose)
    }
    return
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  res.end(buffer)
}

function createNodeHandler(options: RegisterOptions) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const abort = new AbortController()
    // 断线信号必须是"客户端真的走了"，不能拿 `req` 的 'close' 顶替：
    // Node ≥ 16 的 IncomingMessage 在请求体读完时就发 'close'，那样每个 POST
    // 一进 handler 就是 aborted，SSE 会在第一帧之前被自己掐掉（P35 回归现场：
    // 200 + text/event-stream + 0 字节）。请求侧只看 'aborted'（传到一半断开），
    // 响应侧看 'close' 且尚未写完。
    const onAborted = (): void => abort.abort()
    const onResponseClose = (): void => {
      if (!res.writableEnded) abort.abort()
    }
    req.once('aborted', onAborted)
    res.once('close', onResponseClose)
    try {
      const body = await readBody(req, BODY_LIMIT_BYTES)
      if (body.kind === 'too-large') {
        writeTooLarge(res, req)
        return
      }
      const request = buildRequest(req, body, abort.signal)
      if (!isTrustedWebRequest(request, { requireLoopbackHost: true })) {
        await writeResponse(res, jsonFail('FORBIDDEN', '请求未通过本机信任栅栏'), req)
        return
      }
      await writeResponse(res, await options.handler(request), req)
    } catch (error) {
      if (res.headersSent) {
        // 已经写出状态行就无法再改信封，只能断开并记录（路由边界已尽力）。
        console.error('[des-design] 响应已发出后失败:', error)
        res.end()
        return
      }
      await writeResponse(res, jsonError(error), req)
    } finally {
      req.off('aborted', onAborted)
      res.off('close', onResponseClose)
    }
  }
}

/**
 * 在宿主上注册 API；返回释放函数。
 *
 * `webServer` 必须存在；Cordis 的 `inject = ['webServer']` 已保证激活前提。
 *
 * @param host - 提供 `webServer`。
 * @param options - 前缀、方法与统一 handler（`app.fetch`）。
 */
export function registerApi(host: TransportHost, options: RegisterOptions): () => void {
  const disposers: Array<() => void> = []
  if (host.webServer !== undefined) {
    disposers.push(
      host.webServer.register({
        kind: 'prefix',
        path: options.prefix,
        handler: createNodeHandler(options),
      }),
    )
  }
  if (disposers.length === 0) {
    throw new DesDesignError('INTERNAL', '宿主没有提供 webServer，无法挂载 API')
  }
  return () => {
    runDisposers(disposers)
  }
}
