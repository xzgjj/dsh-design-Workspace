/**
 * 批注路由：`/des-design/api/annotations`。
 *
 * 三条动词与三条业务一一对应：列表、追加一条、删除一条。
 * 参数从 query 读（列表/删除）或 body 读（追加），错误由统一错误出口翻译。
 *
 * 注册顺序：先注册具体动词，最后注册 `all` 兜底；Hono 按注册顺序匹配，
 * 兜底放前面会把后注册的动词全部吃掉。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk, methodNotAllowed, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { AnnotationService } from '../services/annotations.js'

const BASE = `${API_PREFIX}/annotations`

/**
 * 注册批注路由。
 *
 * @param app - Hono 实例。
 * @param service - 批注服务。
 */
export function registerAnnotationRoutes(app: Hono, service: AnnotationService): void {
 app.get(BASE, async context => {
  const query = context.req.query()
  return jsonOk(await service.list(query.projectId, query.page))
 })

 app.post(BASE, async context => {
  const body = (await readJsonBodyOr(context.req.raw, {})) as Record<string, unknown>
  return jsonOk(
   await service.create({
    projectId: body.projectId,
    page: body.page,
    mode: body.mode,
    anchor: body.anchor,
    note: body.note,
   }),
   201,
  )
 })

 app.delete(BASE, async context => {
  const query = context.req.query()
  return jsonOk(await service.remove(query.projectId, query.page, query.id))
 })

 // 落点已记录后补说明：坐标与编号不可改，只接受 note。
 app.patch(BASE, async context => {
  const body = (await readJsonBodyOr(context.req.raw, {})) as Record<string, unknown>
  return jsonOk(
   await service.updateNote({ projectId: body.projectId, page: body.page, id: body.id, note: body.note }),
  )
 })

 guardMethod(app, BASE, 'GET, POST, PATCH, DELETE')
}
