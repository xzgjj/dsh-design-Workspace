/**
 * drawai 画布的路由（P19）：页面、bundle、单端点网关。
 *
 * 为什么只有一个 POST 端点：drawai 客户端的全部数据通道就是
 * `POST <save> + x-drawai-save: 1`（读/写/列表/新建/回退/选区都用 action 区分）。
 * 照搬它，客户端代码一行不用改；替换的只有端点字面量（构建期一处，见 `scripts/vendor-drawai`）。
 *
 * 与其余路由的差别（刻意）：本路由回**drawai 协议的裸 JSON**（`{ok:true, doc}`），
 * 不是本插件的 `{ok:true, data}` 信封 —— 信封是给自家客户端用的，这里对面是 vendor 协议。
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import type { Hono } from 'hono'

import { API_PREFIX, PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { jsonError } from '../http.js'
import { guardMethod } from './guard.js'
import type { DrawaiCanvasStore } from '../services/drawai-canvas-store.js'

const BASE = `${API_PREFIX}/canvas/drawai`

/** drawai 协议要求的请求头；缺了就当外部程序直接打，直接拒绝（与 drawai 自身一致）。 */
const DRAWAI_HEADER = 'x-drawai-save'

/** 页面可用资源：脚本只允许自身，图片/字体允许 data 与 blob（画布内嵌素材）。 */
const PAGE_CSP = "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:"

/** bundle 位置：与 `lib/host/index.js` 同级的 `lib/`。 */
function bundlePath(): string {
  return fileURLToPath(new URL('../canvas-drawai.js', import.meta.url))
}

/** 画布页；工程 id 先过白名单再进脚本参数位。 */
function pageHtml(projectId: string): string {
  const id = PROJECT_ID_PATTERN.test(projectId) ? projectId : ''
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>画布</title>
<style>html,body,#root{height:100%;margin:0;background:#fff}</style>
</head>
<body>
<div id="root"></div>
<script>window.__DSD_CANVAS_PROJECT__=${JSON.stringify(id)}</script>
<script src="bundle.js"></script>
</body>
</html>`
}

/** drawai 协议回执：裸 JSON，不套信封。 */
function drawaiJson(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** 只接受确定支持的动作；其余一律显式拒绝，不假装成功。 */
const PASSTHROUGH_ACTIONS = new Set(['selection', 'focus'])

/**
 * 注册 drawai 画布路由。
 *
 * @param app - Hono 实例。
 * @param store - 文档服务。
 */
export function registerDrawaiCanvasRoutes(app: Hono, store: DrawaiCanvasStore): void {
  app.get(`${BASE}/page`, context => {
    const projectId = context.req.query('projectId') ?? ''
    return context.newResponse(pageHtml(projectId), 200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': PAGE_CSP,
    })
  })

  app.get(`${BASE}/bundle.js`, async () => {
    try {
      const body = await readFile(bundlePath())
      return new Response(body, {
        headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' },
      })
    } catch (error) {
      return jsonError(error)
    }
  })

  app.post(`${BASE}/save`, async context => {
    // 与 drawai 一致：少这个头就是外部程序在打，直接 403。
    if (context.req.header(DRAWAI_HEADER) !== '1') {
      throw new DesDesignError('FORBIDDEN', '缺少画布保存请求头')
    }
    const body = (await context.req.json().catch(() => undefined)) as Record<string, unknown> | undefined
    if (body === undefined || body === null || Array.isArray(body)) {
      throw new DesDesignError('BAD_REQUEST', '画布请求体必须是对象')
    }
    const projectId = body.projectId === undefined ? context.req.query('projectId') ?? '' : String(body.projectId)
    if (!PROJECT_ID_PATTERN.test(projectId)) throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')

    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'read') {
      const read = await store.read(projectId)
      return drawaiJson({
        ok: true,
        exists: read.exists,
        ...(read.doc === undefined ? {} : { doc: read.doc }),
        ...(read.doc === undefined ? {} : { notes: read.notes ?? [] }),
        revision: read.revision,
        absolute: store.pathOf(projectId),
        canRevert: await store.hasBackup(projectId),
        highlight: [],
      })
    }

    if (action === 'list') {
      // 本工位不做文件浏览器（"非画布功能不要"）；只告诉客户端"就这一份文档"。
      return drawaiJson({ ok: true, files: [], absolute: [] })
    }

    if (action === 'create') {
      const name = typeof body.name === 'string' ? body.name : ''
      const created = await store.create(projectId, name)
      return drawaiJson({ ok: true, path: created.path, created: created.created })
    }

    if (action === 'revert') {
      const reverted = await store.revert(projectId)
      return drawaiJson({ ok: true, revision: reverted.revision })
    }

    if (action === 'suggest') {
      return drawaiJson({ ok: true, name: '画布' })
    }

    if (PASSTHROUGH_ACTIONS.has(action)) {
      // 选区/聚焦只是"告诉宿主用户在动哪个节点"；本工位没有 AI 观察者，收下即可。
      return drawaiJson({ ok: true })
    }

    if (action !== '') {
      // 生成类（imagegen/media/drawing-task/export-result/render-result…）明确未支持：
      // 返回可读原因，不静默成功，也不让客户端以为"导出已经完成"。
      throw new DesDesignError('OP_UNSUPPORTED', `本工位未启用该画布动作：${action}`)
    }

    const saved = await store.save(projectId, {
      doc: body.doc,
      page: typeof body.page === 'number' ? body.page : undefined,
      baseRevision: typeof body.revision === 'string' ? body.revision : '',
    })
    return drawaiJson({ ok: true, revision: saved.revision, dropped: saved.dropped })
  })

  guardMethod(app, `${BASE}/*`, 'GET, POST')
}
