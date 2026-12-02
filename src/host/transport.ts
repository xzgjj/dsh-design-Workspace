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

/**
 * JSON 请求体临时上限。
 *
 * TODO(N-08)：真实上限必须由最大 deck 与单批 op 载荷实测推出，当前值只是
 * 防止内存被单请求打爆的护栏，不作为验收依据。
 */
export const BODY_LIMIT_BYTES = 8 * 1024 * 1024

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

function buildRequest(req: IncomingMessage, body: BodyRead): Request {
  const host = typeof req.headers.host === 'string' ? req.headers.host : '127.0.0.1'
  const url = new URL(req.url ?? '/', `http://${host}`)
  const init: RequestInit = { method: req.method ?? 'GET', headers: headerPairs(req) }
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

async function writeResponse(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  const buffer = Buffer.from(await response.arrayBuffer())
  res.end(buffer)
}

function createNodeHandler(options: RegisterOptions) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const body = await readBody(req, BODY_LIMIT_BYTES)
      if (body.kind === 'too-large') {
        writeTooLarge(res, req)
        return
      }
      const request = buildRequest(req, body)
      if (!isTrustedWebRequest(request, { requireLoopbackHost: true })) {
        await writeResponse(res, jsonFail('FORBIDDEN', '请求未通过本机信任栅栏'))
        return
      }
      await writeResponse(res, await options.handler(request))
    } catch (error) {
      if (res.headersSent) {
        // 已经写出状态行就无法再改信封，只能断开并记录（路由边界已尽力）。
        console.error('[des-design] 响应已发出后失败:', error)
        res.end()
        return
      }
      await writeResponse(res, jsonError(error))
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
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // 卸载阶段路由已随宿主消失，重复释放不会生效；注释即理由。
      }
    }
  }
}
