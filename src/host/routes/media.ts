/**
 * 生图接入与资源规划路由（P11）。
 *
 * 三条：读配置、写配置、探活；外加一条设计前的资源盘点。
 * 配置里没有明文密钥，`PATCH` 的空串语义是"不改"，`clearKey` 才是删除。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk, methodNotAllowed, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { MediaService } from '../services/media.js'

const BASE = `${API_PREFIX}/media`
const PLAN = `${API_PREFIX}/plan/assets`

/**
 * 注册生图路由。
 *
 * @param app - Hono 实例。
 * @param media - 生图设置与资源规划服务。
 */
export function registerMediaRoutes(app: Hono, media: MediaService): void {
  app.get(BASE, async () => jsonOk(await media.view()))

  app.patch(BASE, async context => {
    const body = (await readJsonBodyOr(context.req.raw, undefined)) as unknown
    return jsonOk(await media.patch(body))
  })

  app.post(`${BASE}/probe`, async () => jsonOk(await media.probe()))

  app.post(PLAN, async context => {
    const body = (await readJsonBodyOr(context.req.raw, undefined)) as unknown
    const source = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
    const projectId = typeof source.projectId === 'string' && source.projectId !== '' ? source.projectId : null
    return jsonOk(await media.plan(projectId))
  })

  guardMethod(app, `${BASE}/*`, 'GET, PATCH, POST')
}
