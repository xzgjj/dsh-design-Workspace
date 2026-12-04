/**
 * PPT 工位路由：导出、引擎状态、候选画框与渲染降级。
 *
 * 所有写操作都要求 `baseRevision`；导出使用请求自身的 AbortSignal，
 * 客户端断开即中止引擎调用（R-08）。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { isRecord } from '../../shared/guards.js'
import { DesDesignError } from '../errors.js'
import { jsonOk,  readJsonBody } from '../http.js'
import { guardMethod } from './guard.js'
import type { PptService } from '../services/ppt.js'

const BASE = `${API_PREFIX}/projects`

function requireRevision(value: unknown): number {
 if (!Number.isInteger(value) || (value as number) < 1) throw new DesDesignError('BAD_REQUEST', 'baseRevision 必须是正整数')
 return value as number
}

/** 旧稿导入（按路径）与上传导入（按字节）两条入口；扩展名分流在服务层。 */
function registerImportRoutes(app: Hono, service: PptService): void {
 // S5：旧稿打开（pptx → 可编辑工程）。
 app.post(`${BASE}/import`, async context => {
  const body = await readJsonBody(context.req.raw).catch(() => null)
  if (!isRecord(body) || typeof body.path !== 'string') throw new DesDesignError('BAD_REQUEST', '需要给出 path')
  const project = await service.importPptx({ path: body.path, ...(typeof body.title === 'string' ? { title: body.title } : {}) })
  return jsonOk({ meta: project.meta }, 201)
 })
 guardMethod(app, `${BASE}/import`, 'POST')

 // 文件选择器只能给字节：用原始 body 上传，文件名走 query；pptx 与 office 文档共用。
 app.post(`${BASE}/import/upload`, async context => {
  const name = context.req.query('name') ?? ''
  if (name.trim() === '') throw new DesDesignError('BAD_REQUEST', '缺少 name（原始文件名）')
  const project = await service.importUpload({ name, bytes: new Uint8Array(await context.req.arrayBuffer()) })
  return jsonOk({ meta: project.meta }, 201)
 })
 guardMethod(app, `${BASE}/import/upload`, 'POST')
}

/**
 * 注册 PPT 工位路由。
 *
 * @param app - Hono 实例。
 * @param service - PPT 业务层。
 */
export function registerPptRoutes(app: Hono, service: PptService): void {
 app.get(`${API_PREFIX}/engine`, async () => jsonOk(await service.engineStatus()))
 guardMethod(app, `${API_PREFIX}/engine`, 'GET, HEAD')

 // S3：运行时读引擎样式能力（主题/蓝图/范本），不复制数据。
 app.get(`${API_PREFIX}/engine/styles`, async () => jsonOk(await service.styles()))
 guardMethod(app, `${API_PREFIX}/engine/styles`, 'GET, HEAD')

 registerImportRoutes(app, service)

 // S5：异步导出队列。旧同步接口保留（单页快速导出仍走它）。
 app.post(`${BASE}/:id/export/jobs`, async context => {
  const body = await readJsonBody(context.req.raw).catch(() => null)
  const dest = isRecord(body) && typeof body.dest === 'string' ? body.dest : undefined
  return jsonOk(service.enqueueExport(context.req.param('id'), dest), 202)
 })
 guardMethod(app, `${BASE}/:id/export/jobs`, 'POST')

 app.get(`${BASE}/:id/export/jobs/:jobId`, async context => {
  const job = service.exportJob(context.req.param('id'), context.req.param('jobId'))
  if (job === null) throw new DesDesignError('NOT_FOUND', '导出任务不存在或不属于该工程')
  return jsonOk(job)
 })

 app.delete(`${BASE}/:id/export/jobs/:jobId`, async context =>
  jsonOk({ canceled: service.cancelExport(context.req.param('id'), context.req.param('jobId')) }))
 guardMethod(app, `${BASE}/:id/export/jobs/:jobId`, 'GET, HEAD, DELETE')

 app.post(`${BASE}/:id/export`, async context => {
  const body = await readJsonBody(context.req.raw).catch(() => null)
  const dest = isRecord(body) && typeof body.dest === 'string' ? body.dest : undefined
  return jsonOk(await service.exportDeck(context.req.param('id'), context.req.raw.signal, dest), 201)
 })
 guardMethod(app, `${BASE}/:id/export`, 'POST')

 app.get(`${BASE}/:id/render`, async context => jsonOk(await service.renderInfo(context.req.param('id'))))
 guardMethod(app, `${BASE}/:id/render`, 'GET, HEAD')

 app.get(`${BASE}/:id/preview`, async context => {
  const html = await service.previewHtml(context.req.param('id'))
  if (html === null) throw new DesDesignError('NOT_FOUND', '还没有与当前版本匹配的导出，请先导出')
  return new Response(html, {
   headers: {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:",
    'cache-control': 'no-store',
   },
  })
 })
 guardMethod(app, `${BASE}/:id/preview`, 'GET, HEAD')

 app.post(`${BASE}/:id/frames`, async context => {
  const body = await readJsonBody(context.req.raw).catch(() => null)
  const slideId = isRecord(body) && typeof body.slideId === 'string' ? body.slideId : undefined
  return jsonOk({ items: await service.createFrames(context.req.param('id'), slideId) }, 201)
 })
 guardMethod(app, `${BASE}/:id/frames`, 'POST')

 app.post(`${BASE}/:id/frames/:frameId/adopt`, async context => {
  const body = await readJsonBody(context.req.raw)
  if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
  return jsonOk(await service.adoptFrame(context.req.param('id'), context.req.param('frameId'), requireRevision(body.baseRevision)))
 })
 guardMethod(app, `${BASE}/:id/frames/:frameId/adopt`, 'POST')

 app.delete(`${BASE}/:id/frames/:frameId`, async context => jsonOk(await service.deleteFrame(context.req.param('id'), context.req.param('frameId'))))
 guardMethod(app, `${BASE}/:id/frames/:frameId`, 'DELETE')
}
