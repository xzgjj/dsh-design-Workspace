/**
 * 唯一传输层：`connection.fetch` 优先，`webServer` 兜底，两条通道共用同一个 app。
 *
 * 为什么两条都注册：`connection.fetch` 的通道语义（尤其子路径匹配）尚未实机
 * 验证（`PLAN.md` 探针 S2），只挂一条一旦语义不同就是整块 API 不可达；
 * 两条同时存在互不冲突，任一条可用即可，卸载时逐个释放。
 *
 * 信任栅栏不在这里偷懒：`webServer` 通道必须校验回环 Host；`connection.fetch`
 * 已继承宿主鉴权，可能没有 Host 头，只校验跨站与 `Origin: null`。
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

export interface FetchRegistration {
  path: string
  methods: string[]
  requestBody?: 'json' | 'streaming'
  fetch: (request: Request) => Promise<Response>
}

export interface TransportHost {
  connection?: { fetch?: { register(spec: FetchRegistration): () => void } }
  webServer?: { register(route: WebRoute): () => void }
  get?(name: string): unknown
}

export interface RegisterOptions {
  /** 路由前缀，例如 `/des-design/api`。 */
  prefix: string
  methods: string[]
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
 * 取 `connection` 服务。
 *
 * 生产环境的 ctx 是 Cordis 代理：未声明 inject 就直接读 `ctx.connection`
 * 会抛 `cannot get property "connection" without inject`。`ctx.get()` 明确
 * 允许无 inject 读取，因此有 get 时只走 get；没有 get 的测试替身才读属性。
 */
function readConnection(host: TransportHost): TransportHost['connection'] {
  if (typeof host.get === 'function') return host.get('connection') as TransportHost['connection']
  return host.connection
}

/**
 * 在宿主上注册 API；返回合并后的释放函数。
 *
 * @param host - 至少提供 `webServer` 或 `connection.fetch` 之一。
 * @param options - 前缀、方法与统一 handler（`app.fetch`）。
 */
export function registerApi(host: TransportHost, options: RegisterOptions): () => void {
  const disposers: Array<() => void> = []
  const fetchChannel = readConnection(host)?.fetch
  if (fetchChannel !== undefined) {
    disposers.push(
      fetchChannel.register({
        path: options.prefix,
        methods: options.methods,
        requestBody: 'streaming',
        fetch: async request =>
          isTrustedWebRequest(request, { requireLoopbackHost: false })
            ? options.handler(request)
            : jsonFail('FORBIDDEN', '请求未通过同源校验'),
      }),
    )
  }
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
    throw new DesDesignError('INTERNAL', '宿主既没有 connection.fetch 也没有 webServer')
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
