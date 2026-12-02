/**
 * 客户端 JSON 调用：统一信封解包与错误码。
 *
 * 两个工位客户端共用，避免"每个页面各写一份 fetch 判断"。
 */

import type { FetchLike } from './types.js'

/** 工位错误：`code` 来自服务端信封。 */
export class WorkbenchError extends Error {
 readonly code: string
 readonly current: number | null

 constructor(code: string, message: string, current: number | null = null) {
  super(message)
  this.name = 'WorkbenchError'
  this.code = code
  this.current = current
 }
}

interface Envelope<T> {
 ok?: boolean
 data?: T
 error?: { code?: string; message?: string; details?: { current?: number } }
}

/**
 * 调 JSON 接口并解包。
 *
 * @param fetchImpl - 宿主 fetch。
 * @param url - 已拼好的 API 地址。
 * @param init - 请求参数。
 */
export async function callJson<T>(fetchImpl: FetchLike, url: string, init?: Record<string, unknown>): Promise<T> {
 const response = await fetchImpl(url, init)
 let body: Envelope<T>
 try {
  body = (await response.json()) as Envelope<T>
 } catch {
  throw new WorkbenchError('BAD_RESPONSE', `服务返回了无法解析的内容（HTTP ${response.status}）`)
 }
 if (!response.ok || body.ok === false) {
  throw new WorkbenchError(body.error?.code ?? `HTTP_${response.status}`, body.error?.message ?? '请求失败', body.error?.details?.current ?? null)
 }
 return body.data as T
}

/** 把错误转成可展示文案；版本冲突带当前修订号。 */
export function describeError(error: unknown): string {
 if (!(error instanceof WorkbenchError)) return error instanceof Error ? error.message : String(error)
 if (error.code !== 'REVISION_CONFLICT') return error.message
 return `版本冲突${error.current === null ? '' : `（服务端 R${error.current}）`}，请刷新后重试`
}
