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

/**
 * 解析 JSON 请求体；语法错误一律 400，不把解析器异常漏成 500。
 */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    throw new DesDesignError('BAD_REQUEST', '请求体不是合法 JSON')
  }
}
