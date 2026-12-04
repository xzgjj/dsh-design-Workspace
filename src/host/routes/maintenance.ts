/**
 * 维护路由：手动 GC 与运行态摘要。
 *
 * GC 只清自有缓存（frames/renders/history/trash/exports），不动作品与登记目录。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk, methodNotAllowed } from '../http.js'
import { guardMethod } from './guard.js'
import { gcDataDir } from '../storage/gc.js'
import type { Metrics } from '../metrics.js'

const BASE = `${API_PREFIX}/maintenance`

/**
 * 注册维护路由。
 *
 * @param app - Hono 实例。
 * @param dataDir - 数据根。
 * @param metrics - 运行态计数。
 */
export function registerMaintenanceRoutes(app: Hono, dataDir: string, metrics: Metrics): void {
 app.post(`${BASE}/gc`, async () => {
  const report = await gcDataDir(dataDir)
  metrics.recordGc(report.bytesFreed)
  return jsonOk(report)
 })
 guardMethod(app, `${BASE}/gc`, 'POST')

 app.get(`${BASE}/report`, async () => jsonOk(metrics.snapshot()))
 guardMethod(app, `${BASE}/report`, 'GET, HEAD')
}
