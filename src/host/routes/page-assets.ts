/**
 * 网页产物直出：`/des-design/api/projects/:id/page/:file`。
 *
 * 右侧浏览器页签用同源 iframe 加载它，因此这里返回 `text/html` 原文，
 * 不是 JSON 信封——调用方是浏览器渲染器，不是插件自己的客户端。
 *
 * 只允许 `<name>.html` 且必须落在工程 `exports/` 目录内；
 * `..`、绝对路径、UNC、设备路径一律 400，不做"尽力猜测"。
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { guardMethod } from './guard.js'
import { projectPath } from '../storage/paths.js'

const BASE = `${API_PREFIX}/projects`
const FILE_NAME = /^[A-Za-z0-9_-]{1,64}\.html$/

/**
 * 注册网页产物路由。
 *
 * @param app - Hono 实例。
 * @param dataDir - 数据根（工程目录按 id 派生）。
 */
export function registerPageAssetRoutes(app: Hono, dataDir: string): void {
 app.get(`${BASE}/:id/page/:file`, async context => {
  const id = context.req.param('id')
  const file = context.req.param('file')
  if (!PROJECT_ID_PATTERN.test(id)) throw new DesDesignError('BAD_REQUEST', 'invalid project id')
  if (!FILE_NAME.test(file)) throw new DesDesignError('BAD_REQUEST', 'invalid page file (expect <name>.html)')

  const path = join(projectPath(dataDir, id), 'exports', file)
  const html = await readFile(path, 'utf8').catch(() => null)
  if (html === null) throw new DesDesignError('NOT_FOUND', `page not found: ${file}`)
  return new Response(html, {
   status: 200,
   headers: {
    'content-type': 'text/html; charset=utf-8',
    // 批注编辑期间页面内容随时会被重新生成；不让浏览器缓存旧页。
    'cache-control': 'no-store',
    // iframe 内只允许自有资源，避免页面脚本回连外网。
    'content-security-policy': "default-src 'self' 'unsafe-inline' data: blob:",
   },
  })
 })

 guardMethod(app, `${BASE}/:id/page/:file`, 'GET, HEAD')
}
