/**
 * 工程路由：只解析参数、调服务、回信封；业务规则全在 `ProjectService`。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/contract.js'
import { jsonOk, methodNotAllowed, readJsonBody } from '../http.js'
import type { ProjectService } from '../services/projects.js'

const BASE = `${API_PREFIX}/projects`

/** 注册 `/projects` 全部读写路由。 */
export function registerProjectRoutes(app: Hono, service: ProjectService): void {
  app.get(BASE, async context => jsonOk(await service.list(context.req.query())))
  app.post(BASE, async context => jsonOk(await service.create(await readJsonBody(context.req.raw)), 201))
  app.all(BASE, () => methodNotAllowed('GET, POST'))

  app.get(`${BASE}/:id`, async context => jsonOk(await service.get(context.req.param('id'), context.req.query('view'))))
  app.patch(`${BASE}/:id`, async context => jsonOk(await service.patch(context.req.param('id'), await readJsonBody(context.req.raw))))
  app.delete(`${BASE}/:id`, async context => jsonOk(await service.remove(context.req.param('id'))))
  app.all(`${BASE}/:id`, () => methodNotAllowed('GET, PATCH, DELETE'))

  app.post(`${BASE}/:id/duplicate`, async context =>
    jsonOk(await service.duplicate(context.req.param('id'), await readJsonBody(context.req.raw)), 201))
  app.post(`${BASE}/:id/ops`, async context => jsonOk(await service.applyOps(context.req.param('id'), await readJsonBody(context.req.raw))))
  app.patch(`${BASE}/:id/payload`, async context => jsonOk(await service.savePayload(context.req.param('id'), await readJsonBody(context.req.raw))))
  app.post(`${BASE}/:id/undo`, async context => jsonOk(await service.undo(context.req.param('id'), await readJsonBody(context.req.raw))))
  app.get(`${BASE}/:id/history`, async context => jsonOk(await service.history(context.req.param('id'), context.req.query('limit'))))
  app.post(`${BASE}/:id/restore`, async context => jsonOk(await service.restore(context.req.param('id'), await readJsonBody(context.req.raw))))
}