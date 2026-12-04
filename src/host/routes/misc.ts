/**
 * 目录 / 示例 / 资产路由；资产是二进制，不走 JSON 信封。
 */

import type { Hono } from 'hono'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

import { API_PREFIX } from '../../shared/api-paths.js'
import type { ExampleEntry, Page, ProjectKind, StationWorkspaceView } from '../../shared/contract.js'
import { jsonFail, jsonOk } from '../http.js'
import { listExamples, readAsset } from '../services/assets.js'
import { readCatalog } from '../services/catalog.js'

const STATIONS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']

/** 注册只读路由。 */
export function registerMiscRoutes(app: Hono, dataDir: string): void {
  app.get(`${API_PREFIX}/catalog`, context => jsonOk(readCatalog()))
  // 工位工作区：目录固定落在 dataDir/workspaces/<kind>，各工位互不共用。
  app.get(`${API_PREFIX}/station-workspace/:kind`, async context => {
    const kind = context.req.param('kind') as ProjectKind
    if (!STATIONS.includes(kind)) return jsonFail('BAD_REQUEST', '未知工位')
    const path = join(dataDir, 'workspaces', kind)
    await mkdir(path, { recursive: true })
    const view: StationWorkspaceView = { kind, path }
    return jsonOk(view)
  })
  app.get(`${API_PREFIX}/examples`, context => {
    const page: Page<ExampleEntry> = { items: listExamples(), nextCursor: null }
    return jsonOk(page)
  })
  app.get(`${API_PREFIX}/assets/:sha`, async context => {
    const asset = await readAsset(dataDir, context.req.param('sha'))
    return new Response(new Uint8Array(asset.data), {
      status: 200,
      headers: { 'content-type': asset.type, 'cache-control': 'public, max-age=31536000, immutable' },
    })
  })
}
