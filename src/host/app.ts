/**
 * Hono app 装配：只有一条 `/status` 时也走同一套 app，后续阶段只往里加路由。
 *
 * 边界职责：未知路径 404、方法不对 405（带 Allow）、未预期异常 500；
 * 业务路由只负责读参数、调服务、回信封。
 */

import { Hono } from 'hono'

import { API_PREFIX, type StatusView } from '../shared/contract.js'
import { jsonError, jsonFail, jsonOk } from './http.js'

export interface AppDeps {
  status: () => Promise<StatusView>
  /** 追加业务路由；P1 起由 `routes/index.ts` 注入。 */
  attach?: (app: Hono) => void
}

function methodNotAllowed(): Response {
  const response = jsonFail('METHOD_NOT_ALLOWED', '该方法不被支持')
  response.headers.set('allow', 'GET, HEAD')
  return response
}

/**
 * 创建 API app。
 *
 * @param deps - 状态读取与可选路由挂载。
 * @returns 可用 `app.fetch(request)` 驱动的 Hono 实例。
 */
export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  app.get(`${API_PREFIX}/status`, async context => jsonOk(await deps.status()))
  app.all(`${API_PREFIX}/status`, () => methodNotAllowed())

  deps.attach?.(app)

  app.notFound(context => jsonFail('NOT_FOUND', `没有这个接口：${context.req.path}`))
  app.onError(error => jsonError(error))
  return app
}
