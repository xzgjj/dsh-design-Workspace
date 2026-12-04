/**
 * 插件设置路由（P6 F4）：设置域里"设计工作台"页签读写的就是这两条。
 *
 * 只读当前值给整份对象；写只接受片段，未出现的字段沿用原值。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { toImageView, type PluginSettings } from '../../shared/settings.js'
import { jsonOk, methodNotAllowed, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { SettingsStore } from '../services/settings-store.js'

const BASE = `${API_PREFIX}/settings`

/** 整份设置里含明文密钥的那一组换成脱敏视图；界面只需要知道"有没有"。 */
function publicView(settings: PluginSettings): Record<string, unknown> {
  return { ...settings, image: toImageView(settings.image) }
}

/** 生图组只允许经 `/media` 改写，避免整份 PATCH 顺带覆盖密钥。 */
function withoutImage(body: unknown): unknown {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return body
  const { image: _dropped, ...rest } = body as Record<string, unknown>
  return rest
}

/**
 * 注册设置路由。
 *
 * @param app - Hono 实例。
 * @param store - 设置读写服务。
 */
export function registerSettingsRoutes(app: Hono, store: SettingsStore): void {
  app.get(BASE, async () => jsonOk(publicView(await store.read())))

  app.patch(BASE, async context => {
    const body = (await readJsonBodyOr(context.req.raw, undefined)) as unknown
    return jsonOk(publicView(await store.patch(withoutImage(body))))
  })

  guardMethod(app, `${BASE}/*`, 'GET, PATCH')
}
