/**
 * HTTP 边界的统一收口：所有路由只经这里产出信封。
 *
 * 成功一定 `{ok:true,data}`；失败一定 `{ok:false,error}`，状态码由
 * `ERROR_STATUS` 唯一决定，路由不得自己另写一套。
 */

import type { Envelope } from '../shared/contract.js'
import { DesDesignError, statusFor, toEnvelope } from './errors.js'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

/** 成功信封；`status` 默认 200，创建类用 201。 */
export function jsonOk<T>(data: T, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data } satisfies Envelope<T>), { status, headers: JSON_HEADERS })
}

/** 任何异常都走这里：已知错误用其码，未知错误落 500 并保留原因。 */
export function jsonError(error: unknown): Response {
  const envelope = toEnvelope(error)
  const status = envelope.ok ? 500 : statusFor(envelope.error.code)
  if (!(error instanceof DesDesignError)) console.error('[des-design] 未预期异常:', error)
  return new Response(JSON.stringify(envelope), { status, headers: JSON_HEADERS })
}

/** 用一个错误码产出失败响应（栅栏与 405 等边界用）。 */
export function jsonFail(code: DesDesignError['code'], message: string): Response {
  return jsonError(new DesDesignError(code, message))
}

/** 405 响应；`allow` 按路由真实支持的方法填写。 */
export function methodNotAllowed(allow: string): Response {
  const response = jsonFail('METHOD_NOT_ALLOWED', '该方法不被支持')
  response.headers.set('allow', allow)
  return response
}

/** 单个 JSON 请求体上限：4 MB。画稿载荷按 MB 级设计，超出几乎一定是误传大文件。 */
export const MAX_BODY_BYTES = 4 * 1024 * 1024

/** 按块读取请求体，超过上限立即取消流，避免先把整个 body 读进内存再判断。 */
async function readCapped(request: Request, limit: number): Promise<string> {
  const body = request.body
  if (body === null) return ''
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new DesDesignError('PAYLOAD_TOO_LARGE', `请求体超过上限（${limit / 1024 / 1024} MB）`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

/**
 * 解析 JSON 请求体；语法错误一律 400，不把解析器异常漏成 500。
 *
 * @throws DesDesignError `PAYLOAD_TOO_LARGE` 超过 `MAX_BODY_BYTES`；`BAD_REQUEST` 不是合法 JSON。
 */
export async function readJsonBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? Number.NaN)
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new DesDesignError('PAYLOAD_TOO_LARGE', `请求体超过上限（${MAX_BODY_BYTES / 1024 / 1024} MB）`)
  }
  const text = await readCapped(request, MAX_BODY_BYTES)
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new DesDesignError('BAD_REQUEST', '请求体不是合法 JSON')
  }
}

/**
 * 容错版 JSON 解析：坏 JSON 退回 `fallback`，但超限仍然拒绝。
 *
 * 给"body 可选、缺字段走默认"的路由用；解析错误可以降级，体积超限不能。
 */
export async function readJsonBodyOr<T>(request: Request, fallback: T): Promise<unknown | T> {
  try {
    return await readJsonBody(request)
  } catch (error) {
    if (error instanceof DesDesignError && error.code === 'BAD_REQUEST') return fallback
    throw error
  }
}
