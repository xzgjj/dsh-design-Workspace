/**
 * 内部追踪路由（P13-2）：只对本机、且显式带 `x-dsh-trace: 1` 的请求开放。
 *
 * 不公开的三层含义：
 * 1. 不出现在 `/status.capabilities`，不写进 README 与插件市场描述；
 * 2. 缺请求头一律 404（不是 403，避免暴露"这里有个接口"）；
 * 3. 只回元信息（模型路由、产物路径/字节/摘要），不回产物正文。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/contract.js'
import { isTraceKind } from '../trace/store.js'
import type { TraceStore } from '../trace/store.js'
import { jsonFail, jsonOk } from '../http.js'
import { guardMethod } from './guard.js'

/** 调试请求必须带的头；值固定为 `1`。 */
export const TRACE_HEADER = 'x-dsh-trace'

const BASE = `${API_PREFIX}/trace`

/** 请求头不对就当作路径不存在。 */
function hidden(): Response {
  return jsonFail('NOT_FOUND', '接口不存在')
}

/** `since` 只接受非负整数毫秒；缺省或非法值都当没给。 */
function sinceOf(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined
}

/** `limit` 收敛到 1–2000；缺省或非法值用默认 200。 */
function limitOf(raw: string | undefined): number {
  if (raw === undefined || raw === '') return 200
  const value = Number(raw)
  return Number.isInteger(value) ? Math.min(Math.max(value, 1), 2000) : 200
}

/**
 * 注册追踪路由。
 *
 * @param app - Hono 实例。
 * @param store - 追踪存储（HTTP 与 CLI 共用）。
 */
export function registerTraceRoutes(app: Hono, store: TraceStore): void {
  app.get(`${BASE}/events`, async context => {
    if (context.req.header(TRACE_HEADER) !== '1') return hidden()
    const kind = context.req.query('kind')
    const result = await store.read({
      since: sinceOf(context.req.query('since')),
      kind: isTraceKind(kind) ? kind : undefined,
      limit: limitOf(context.req.query('limit')),
    })
    return jsonOk(result)
  })

  app.get(`${BASE}/artifacts/:id`, async context => {
    if (context.req.header(TRACE_HEADER) !== '1') return hidden()
    const id = context.req.param('id')
    const { events } = await store.read({ kind: 'artifact', limit: 2000 })
    const match = events.find(event => event.id === id)
    if (match === undefined) return jsonFail('NOT_FOUND', '产物事件不存在')
    return jsonOk(match)
  })

  guardMethod(app, `${BASE}/*`, 'GET, HEAD')
}
