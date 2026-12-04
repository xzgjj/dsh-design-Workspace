/**
 * 引擎能力路由（S0.5 / S1 / S3 共用）：设置页"设计"分栏与 PPT 样式库都读这里。
 *
 * 只读，不触发生成；探测失败也返回 200 + `available:false`，让界面显示降级卡片。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { jsonOk, methodNotAllowed } from '../http.js'
import { guardMethod } from './guard.js'
import { inspectWebSkills } from '../adapters/web.js'
import { PAGE_STYLES } from '../../shared/web-page.js'

export interface EngineRouteDeps {
  /** PPT 样式目录（走引擎能力，失败时不抛）。 */
  pptStyles: () => Promise<unknown>
  /** 网页 skill 探测结果。 */
  webSkills: () => Array<{ name: string; layer: string; label: string; purpose: string; detected: boolean }>
}

/**
 * 注册引擎能力路由。
 *
 * @param app - Hono 实例。
 * @param deps - 样式与 skill 探测。
 */
export function registerEngineRoutes(app: Hono, deps: EngineRouteDeps): void {
  app.get(`${API_PREFIX}/engine/skills`, async () =>
    jsonOk({
      web: deps.webSkills(),
      pageStyles: PAGE_STYLES.map(style => ({ id: style.id, label: style.label })),
    }))
  guardMethod(app, `${API_PREFIX}/engine/skills`, 'GET, HEAD')

  app.get(`${API_PREFIX}/engine/catalog`, async () => jsonOk({ ppt: await deps.pptStyles() }))
  guardMethod(app, `${API_PREFIX}/engine/catalog`, 'GET, HEAD')
}

/** 默认探测：设置页在没有注入时也能拿到一份真实结果。 */
function defaultWebSkills(): ReturnType<typeof inspectWebSkills> {
  return inspectWebSkills()
}
