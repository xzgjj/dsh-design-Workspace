/**
 * 插件设置路由（P6 F4）：设置域里"设计工作台"页签读写的就是这两条。
 *
 * 只读当前值给整份对象；写只接受片段，未出现的字段沿用原值。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/contract.js'
import { jsonOk, methodNotAllowed } from '../http.js'
import type { SettingsStore } from '../services/settings-store.js'

const BASE = `${API_PREFIX}/settings`

/**
 * 注册设置路由。
 *
 * @param app - Hono 实例。
 * @param store - 设置读写服务。
 */
export function registerSettingsRoutes(app: Hono, store: SettingsStore): void {
  app.get(BASE, async () => jsonOk(await store.read()))

  app.patch(BASE, async context => {
    const body = (await context.req.json().catch(() => undefined)) as unknown
    return jsonOk(await store.patch(body))
  })

  app.all(`${BASE}/*`, () => methodNotAllowed('GET, PATCH'))
}
