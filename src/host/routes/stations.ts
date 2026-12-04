/**
 * 三工位路由：检查、截图降级与导出。
 *
 * 写路径仍走 `/projects/:id/payload`；这里只做只读检查与产物生成。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { isRecord } from '../../shared/guards.js'
import { jsonOk, methodNotAllowed, readJsonBody, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { StationService } from '../services/stations.js'

const BASE = `${API_PREFIX}/projects`

/**
 * 注册三工位路由。
 *
 * @param app - Hono 实例。
 * @param service - 三工位业务层。
 */
export function registerStationRoutes(app: Hono, service: StationService): void {
 app.post(`${BASE}/:id/check`, async context => jsonOk(await service.check(context.req.param('id'))))
 guardMethod(app, `${BASE}/:id/check`, 'POST')

 // S1：一句话 brief → 真渲染单页 HTML（缺 skill/Playwright 时回 degraded）。
 app.post(`${BASE}/:id/station/generate`, async context => {
  const body = await readJsonBodyOr(context.req.raw, {}) as { title?: string; goal?: string; audience?: string; sections?: string[]; styleId?: string }
  return jsonOk(await service.generatePage(context.req.param('id'), body), 201)
 })
 guardMethod(app, `${BASE}/:id/station/generate`, 'POST')

 app.post(`${BASE}/:id/station/render`, async context => jsonOk(await service.renderInfo(context.req.param('id'))))
 guardMethod(app, `${BASE}/:id/station/render`, 'POST')

 app.get(`${BASE}/:id/station/preview`, async context => jsonOk(await service.pagePreview(context.req.param('id'))))
 guardMethod(app, `${BASE}/:id/station/preview`, 'GET, HEAD')

 app.post(`${BASE}/:id/station/export`, async context => {
  const body = await readJsonBody(context.req.raw).catch(() => null)
  const dest = isRecord(body) && typeof body.dest === 'string' ? body.dest : undefined
  return jsonOk(await service.exportStation(context.req.param('id'), dest), 201)
 })
 guardMethod(app, `${BASE}/:id/station/export`, 'POST')
}
