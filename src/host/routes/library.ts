/**
 * 作品库路由：列表 / 登记 / 移出 / 重定位。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk,  readJsonBody } from '../http.js'
import { guardMethod } from './guard.js'
import type { LibraryService } from '../services/library.js'

const BASE = `${API_PREFIX}/library`

/** 注册 `/library` 路由。 */
export function registerLibraryRoutes(app: Hono, service: LibraryService): void {
  app.get(BASE, async context => jsonOk(await service.list()))
  app.post(BASE, async context => jsonOk(await service.add(await readJsonBody(context.req.raw))))
  guardMethod(app, BASE, 'GET, POST')

  app.delete(`${BASE}/:id`, async context => jsonOk(await service.remove(context.req.param('id'))))
  app.post(`${BASE}/:id/relink`, async context => jsonOk(await service.relink(context.req.param('id'), await readJsonBody(context.req.raw))))
}
