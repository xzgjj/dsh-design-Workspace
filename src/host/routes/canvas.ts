/**
 * 画布工位的页面与静态资源（P8）。
 *
 * 画布引擎（Excalidraw）单独打成一个浏览器 bundle，装在 iframe 里跑：
 * 主客户端 bundle 不引入第二套 React，也不被画布依赖撑大；
 * iframe 与宿主同源，`postMessage` 与 `fetch` 都不用开新信任面。
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import type { Hono } from 'hono'

import { API_PREFIX, PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { jsonError, jsonOk, methodNotAllowed } from '../http.js'
import { guardMethod } from './guard.js'
import type { CanvasStore } from '../services/canvas-store.js'

const BASE = `${API_PREFIX}/canvas`


/** 构建产物位置：与 `lib/host/index.js` 同级的 `lib/`。 */
function bundlePath(name: string): string {
  return fileURLToPath(new URL(`../../${name}`, import.meta.url))
}

/** 画布页 HTML；projectId 先过白名单再拼进脚本参数位。 */
function pageHtml(projectId: string): string {
  const id = PROJECT_ID_PATTERN.test(projectId) ? projectId : ''
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>画布</title>
<link rel="stylesheet" href="bundle.css">
<style>html,body,#root{height:100%;margin:0;background:#fff}</style>
</head>
<body>
<div id="root"></div>
<script>window.__DSD_CANVAS_PROJECT__=${JSON.stringify(id)}</script>
<script src="bundle.js"></script>
</body>
</html>`
}

/**
 * 注册画布路由。
 *
 * @param app - Hono 实例。
 * @param store - 画布读写服务。
 */
export function registerCanvasRoutes(app: Hono, store: CanvasStore): void {
  app.get(`${BASE}/page`, context => {
    const projectId = context.req.query('projectId') ?? ''
    return context.newResponse(pageHtml(projectId), 200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      // 只允许同源脚本；字体与图片走 data URI 或同源。
      'content-security-policy': "default-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:",
    })
  })

  app.get(`${BASE}/bundle.js`, async () => {
    try {
      const body = await readFile(bundlePath('canvas.js'))
      return new Response(body, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } })
    } catch (error) {
      return jsonError(error)
    }
  })

  app.get(`${BASE}/bundle.css`, async () => {
    try {
      const body = await readFile(bundlePath('canvas.css'))
      return new Response(body, { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' } })
    } catch {
      // 样式缺失不该让画布整页 500：返回空样式，画布仍可操作。
      return new Response('', { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' } })
    }
  })

  app.get(`${BASE}/doc/:id`, async context => jsonOk(await store.read(context.req.param('id'))))

  app.put(`${BASE}/doc/:id`, async context => {
    const body = (await context.req.json().catch(() => undefined)) as unknown
    return jsonOk(await store.save(context.req.param('id'), body))
  })

  guardMethod(app, `${BASE}/*`, 'GET, PUT')
}
