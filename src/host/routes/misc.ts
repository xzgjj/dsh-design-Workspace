/**
 * 目录 / 示例 / 资产路由；资产是二进制，不走 JSON 信封。
 */

import type { Hono } from 'hono'

import { API_PREFIX, type ExampleEntry, type Page } from '../../shared/contract.js'
import { jsonOk } from '../http.js'
import { listExamples, readAsset } from '../services/assets.js'
import { readCatalog } from '../services/catalog.js'

/** 注册只读路由。 */
export function registerMiscRoutes(app: Hono, dataDir: string): void {
  app.get(`${API_PREFIX}/catalog`, context => jsonOk(readCatalog()))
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
