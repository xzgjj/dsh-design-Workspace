/**
 * P27 融合工作台的后端面：实时画面、桥脚本、工作区自定义风格。
 *
 * 三条约束：
 * - 画面只读当前 revision（改稿不必先导出）；
 * - 桥脚本整段返回，iframe 是 `blob:` 文档，拿不到同源模块；
 * - 自定义风格仅在工作区生效，不动引擎主题表。
 */

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { DesDesignError } from '../errors.js'
import { jsonOk, readJsonBody } from '../http.js'
import { BRIDGE_JS } from '../services/ppt-bridge-script.js'
import type { LiveDeckService } from '../services/live-deck.js'
import type { ThemeStore } from '../services/theme-store.js'
import { guardMethod } from './guard.js'

const BASE = `${API_PREFIX}/ppt01`

/**
 * 注册融合工作台路由。
 *
 * @param app - Hono 实例。
 * @param live - 实时画面服务。
 * @param themes - 工作区自定义风格。
 */
export function registerPpt01Routes(app: Hono, live: LiveDeckService, themes: ThemeStore): void {
  app.get(`${BASE}/bridge.js`, () => new Response(BRIDGE_JS, {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      // 只给本机同源调试用；桥已内联进 deck.html，不需要跨源抓取。
      'cache-control': 'no-store',
    },
  }))
  guardMethod(app, `${BASE}/bridge.js`, 'GET, HEAD')

  app.get(`${BASE}/projects/:id/frames`, async context => {
    const html = await live.frameHtml(context.req.param('id'))
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    })
  })
  guardMethod(app, `${BASE}/projects/:id/frames`, 'GET, HEAD')

  app.get(`${BASE}/themes`, async () => jsonOk({ items: await themes.list() }))
  app.post(`${BASE}/themes`, async context => jsonOk(await themes.create(await readJsonBody(context.req.raw)), 201))
  // 同路径的 GET/HEAD 与 POST 必须先把方法全注册完再挂 405 兜底，否则 POST 会被 GET 的 all 拦住。
  guardMethod(app, `${BASE}/themes`, 'GET, HEAD, POST')

  app.patch(`${BASE}/themes/:id`, async context => jsonOk(await themes.update(context.req.param('id'), await readJsonBody(context.req.raw))))
  app.delete(`${BASE}/themes/:id`, async context => jsonOk(await themes.remove(context.req.param('id'))))
  guardMethod(app, `${BASE}/themes/:id`, 'PATCH, DELETE')
}
