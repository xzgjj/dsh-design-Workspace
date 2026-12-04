/**
 * 模型调用桥的设置面（P22）：只服务设置页，不暴露给模型。
 *
 * 九条路由的分工：看状态（view/tools/sessions/calls）、改策略（patch）、
 * 自检（probe）、试调用（invoke）、结束会话（sessions/:pid/stop）、取片段（snippet）。
 * `invoke` 与 MCP 走同一个内核，因此"界面测通"对模型侧是有意义的。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { DesDesignError } from '../errors.js'
import { jsonOk, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { BridgeService } from '../bridge/service.js'

const BASE = `${API_PREFIX}/bridge`

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/**
 * 注册桥设置路由。
 *
 * @param app - Hono 实例。
 * @param bridge - 桥内核（与 MCP / CLI 同一实例的同一份实现）。
 */
export function registerBridgeRoutes(app: Hono, bridge: BridgeService): void {
  app.get(BASE, async () => jsonOk(await bridge.view()))

  app.patch(BASE, async context => {
    const body = await readJsonBodyOr(context.req.raw, undefined)
    return jsonOk(await bridge.patch(body as unknown))
  })

  guardMethod(app, BASE, 'GET, PATCH')

  app.get(`${BASE}/tools`, async () => jsonOk(await bridge.toolsPayload()))

  app.post(`${BASE}/probe`, async () => jsonOk(await bridge.probe()))

  app.post(`${BASE}/invoke`, async context => {
    const body = record(await readJsonBodyOr(context.req.raw, undefined))
    if (typeof body.tool !== 'string' || body.tool === '') {
      throw new DesDesignError('BAD_REQUEST', '缺少 tool')
    }
    const result = await bridge.invoke({
      tool: body.tool,
      args: body.args,
      ...(body.confirm === true ? { confirm: true } : {}),
      sessionId: 'ui',
    })
    return jsonOk({ result })
  })

  app.get(`${BASE}/sessions`, async () => jsonOk({ items: await bridge.sessions() }))

  app.post(`${BASE}/sessions/:pid/stop`, async context => {
    const pid = Number(context.req.param('pid'))
    return jsonOk(await bridge.stop(pid))
  })

  app.get(`${BASE}/calls`, async context => {
    const limit = Number(context.req.query('limit') ?? '50')
    return jsonOk(await bridge.calls(Number.isFinite(limit) ? limit : 50))
  })

  app.delete(`${BASE}/calls`, async () => jsonOk(await bridge.clearCalls()))

  app.get(`${BASE}/snippet`, async () => jsonOk(bridge.snippet()))

  guardMethod(app, `${BASE}/*`, 'GET, POST, DELETE')
}
