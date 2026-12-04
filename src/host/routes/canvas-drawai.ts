/**
 * drawai 画布的路由（P19）：页面、bundle、单端点网关、保存位置、状态查询。
 *
 * 为什么只有一个 POST 端点：drawai 客户端的全部数据通道就是
 * `POST <save> + x-drawai-save: 1`（读/写/列表/新建/回退/选区都用 action 区分）。
 * 照搬它，客户端代码一行不用改；替换的只有端点字面量（构建期一处）。
 *
 * 与其余路由的差别（刻意）：本路由回**drawai 协议的裸 JSON**（`{ok:true, doc}`），
 * 不是本插件的 `{ok:true, data}` 信封 —— 信封是给自家客户端用的，这里对面是 vendor 协议。
 * 错误也在这一层翻成 vendor 认的 `{ok:false, error:'…', code:'…'}`（`error` 必须是字符串，
 * 否则画布只会看到 `[object Object]`）。`GET /status` 是给自家外壳用的，仍走信封。
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import type { Hono } from 'hono'

import { API_PREFIX } from '../../shared/api-paths.js'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError, statusFor } from '../errors.js'
import { jsonError, readJsonBodyOr } from '../http.js'
import { guardMethod } from './guard.js'
import type { NativeDirectoryPicker } from '../host-seam.js'
import type { DrawaiCanvasStore } from '../services/drawai-canvas-store.js'
import type { TraceRecorder } from '../trace/recorder.js'

const BASE = `${API_PREFIX}/canvas/drawai`

/** drawai 协议要求的请求头；缺了就当外部程序直接打，直接拒绝（与 drawai 自身一致）。 */
const DRAWAI_HEADER = 'x-drawai-save'

/** 页面可用资源：脚本只允许自身，图片/字体允许 data 与 blob（画布内嵌素材）。 */
const PAGE_CSP = "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:"

/** bundle 位置：与 `lib/host/index.js` 同级的 `lib/`。 */
function bundlePath(): string {
  return fileURLToPath(new URL('../canvas-drawai.js', import.meta.url))
}

/** 画布页；目标路径与工程 id 只以 JSON 字符串注入，不拼进 HTML 属性。 */
function pageHtml(target: string, projectId: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>画布</title>
<style>
html,body,#root{height:100%;margin:0;background:#fff}
/* P30-3 兼容层：vendor 把节点内联编辑的输入框外观（.drawai-edit，写死 color:#000、透明底）
   复用到深色的「文件」菜单面板上，导致「新建画布」里的默认文件名黑字压黑底、看不见。
   这里只补菜单输入框的前景色与光标色，不动 vendor 字节，也不影响画布里的内联编辑。 */
.drawai-docmenu .doc-menu-input{color:#E8ECF4;caret-color:#E8ECF4}
.drawai-docmenu .doc-menu-input::placeholder{color:#8C97AB}
</style>
</head>
<body>
<div id="root"></div>
<script>window.__DSD_CANVAS_TARGET__=${JSON.stringify(target)};window.__DSD_CANVAS_PROJECT__=${JSON.stringify(projectId)}</script>
<script src="bundle.js"></script>
</body>
</html>`
}

/** 一条 drawai 回执：先算出状态与载荷，最后统一序列化一次。 */
interface Reply {
  status: number
  payload: Record<string, unknown>
}

/** drawai 协议回执：裸 JSON，不套信封。 */
function drawaiJson(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** 错误翻成 vendor 认的形状：`error` 是字符串，`code` 给我方排错。 */
function failureReply(error: unknown): Reply {
  if (error instanceof DesDesignError) {
    return { status: statusFor(error.code), payload: { ok: false, error: error.message, code: error.code } }
  }
  return {
    status: 500,
    payload: { ok: false, error: '画布服务内部错误', code: 'INTERNAL' },
  }
}

/** 只接受确定支持的动作；其余一律显式拒绝，不假装成功。 */
const PASSTHROUGH_ACTIONS = new Set(['selection', 'focus'])

/**
 * 任务轮询：本工位按 W-1 裁掉了生成/导出/镜头能力，客户端仍然每 1.5 秒问一次"有任务吗"。
 *
 * 回空列表是**事实**（这里确实没有任务），不是假装成功：不改这条，画布每 1.5 秒吃三条 422，
 * 控制台与网络面板被刷满，看着就像"点了没反应"。
 */
const TASK_POLL_ACTIONS = new Set(['drawing-task-list', 'media-video-export-list', 'motion-task-list'])

/** 目录选择器（宿主席）；没有就如实报错，让用户自己在页面里换位置。 */
type Picker = NativeDirectoryPicker | undefined

/** 取字符串字段，其他类型一律当空串（vendor 也会传 null）。 */
function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** 页面要打开的目标：工程 id 优先（先看 `last.json`），其次绝对/相对路径；都没给就是空画布。 */
async function pageTarget(store: DrawaiCanvasStore, projectId: string, path: string): Promise<string> {
  if (PROJECT_ID_PATTERN.test(projectId)) return store.lastPath(projectId)
  if (path.length === 0) return ''
  // 路径非法不该 500：页面照样能开，只是回到"没有目标"的空画布（可新建/打开）。
  return store.resolvePath(path).catch(() => '')
}

/** read：没路径就是"还没画过"，不是 404。 */
async function readAction(store: DrawaiCanvasStore, path: string): Promise<Reply> {
  if (path.length === 0) return { status: 200, payload: { ok: true, exists: false, revision: '', highlight: [] } }
  const read = await store.read(path)
  const present = read.doc === undefined ? {} : { doc: read.doc, notes: read.notes ?? [] }
  return {
    status: 200,
    payload: {
      ok: true,
      exists: read.exists,
      ...present,
      revision: read.revision,
      absolute: read.path,
      canRevert: await store.hasBackup(path),
      highlight: [],
    },
  }
}

/** create：工程内有工程 id 就落工程目录，否则落保存位置；同名不覆盖。 */
async function createAction(store: DrawaiCanvasStore, body: Record<string, unknown>): Promise<Reply> {
  const created = await store.create(str(body.name), str(body.projectId))
  if (created.exists) {
    return { status: 200, payload: { ok: false, exists: true, error: 'already exists' } }
  }
  return { status: 200, payload: { ok: true, path: created.path, absolute: created.path } }
}

/**
 * suggest：给一个没被占用的默认名字（`untitled` / `untitled-2` …），与上游面板的说明一致。
 *
 * 不给时间戳：上游把它当"能直接回车就用"的名字，`untitled-12041800` 又长又难认。
 * 只探名不落盘 —— 用户可能点取消。
 */
async function suggestAction(store: DrawaiCanvasStore, body: Record<string, unknown>): Promise<Reply> {
  const base = str(body.base).length > 0 ? str(body.base) : 'untitled'
  const listed = await store.list()
  const taken = new Set(listed.files.map(file => (file.split('/').pop() ?? '').replace(/\.drawai$/i, '')))
  if (!taken.has(base)) return { status: 200, payload: { ok: true, name: base } }
  for (let index = 2; index <= 500; index += 1) {
    const candidate = `${base}-${String(index)}`
    if (!taken.has(candidate)) return { status: 200, payload: { ok: true, name: candidate } }
  }
  return { status: 200, payload: { ok: true, name: `${base}-${String(Date.now())}` } }
}

/** 写：整份覆盖；revision 不一致 409，`createOnly` 遇到已存在目标则如实报 exists。 */
async function writeAction(store: DrawaiCanvasStore, body: Record<string, unknown>, path: string): Promise<Reply> {
  if (path.length === 0) throw new DesDesignError('BAD_REQUEST', '缺少画布路径')
  const saved = await store.save(path, {
    doc: body.doc,
    page: typeof body.page === 'number' ? body.page : undefined,
    baseRevision: str(body.revision),
    createOnly: body.createOnly === true,
  })
  if (saved.kind === 'exists') return { status: 200, payload: { ok: false, exists: true, error: 'already exists' } }
  return {
    status: 200,
    payload: {
      ok: true,
      revision: saved.revision,
      dropped: saved.dropped,
      path: saved.path,
      absolute: saved.path,
      bytes: saved.bytes,
    },
  }
}

/** 单端点网关：按 action 分派，未知动作显式 422。 */
async function saveAction(store: DrawaiCanvasStore, body: Record<string, unknown>): Promise<Reply> {
  const action = str(body.action)
  const path = str(body.path)

  if (action === 'read') return readAction(store, path)
  if (action === 'list') {
    const listed = await store.list(str(body.dir).length > 0 ? str(body.dir) : undefined)
    return { status: 200, payload: { ok: true, files: listed.files, absolute: listed.absolute } }
  }
  if (action === 'create') return createAction(store, body)
  if (action === 'revert') {
    if (path.length === 0) throw new DesDesignError('BAD_REQUEST', '缺少画布路径')
    const reverted = await store.revert(path)
    return { status: 200, payload: { ok: true, revision: reverted.revision, absolute: reverted.path } }
  }
  if (action === 'suggest') return suggestAction(store, body)
  // 选区/聚焦只是"告诉宿主用户在动哪个节点"；本工位没有 AI 观察者，收下即可。
  if (PASSTHROUGH_ACTIONS.has(action)) return { status: 200, payload: { ok: true } }
  // 任务轮询：能力已裁，任务必然为空；回空列表让客户端的轮询安静下来。
  if (TASK_POLL_ACTIONS.has(action)) return { status: 200, payload: { ok: true, jobs: [] } }
  if (action !== '') {
    // 生成类（imagegen/media/drawing-task/export-result/render-result…）明确未支持：
    // 返回可读原因，不静默成功，也不让客户端以为"导出已经完成"。
    throw new DesDesignError('OP_UNSUPPORTED', `本工位未启用该画布动作：${action}`)
  }
  return writeAction(store, body, path)
}

/** 换保存位置：body 带 dir 就直接用；不带才问宿主目录选择器，问不到如实 422。 */
async function pickDir(picker: (() => Picker) | undefined, body: Record<string, unknown>): Promise<string> {
  const dir = str(body.dir)
  if (dir.length > 0) return dir
  const capsule = picker?.()?.capability()
  const picked = capsule?.kind === 'native' && typeof capsule.pick === 'function'
    ? await capsule.pick(new AbortController().signal).catch(() => null)
    : null
  if (picked === null) throw new DesDesignError('OP_UNSUPPORTED', '当前宿主没有目录选择器；请在 body 里用 dir 指定绝对路径')
  return picked
}

/** 保存审计只记写与回退：读是 3 秒一次的轮询，记下来只会把日志变成噪声。 */
function auditWorthy(action: string): boolean {
  return action === '' || action === 'revert' || action === 'create'
}

/**
 * 注册 drawai 画布路由。
 *
 * @param app - Hono 实例。
 * @param store - 画布文件服务。
 * @param picker - 宿主目录选择器（可缺省）。
 * @param recorder - 追踪记录器（可缺省）：保存审计复用同一条通道，不新开日志。
 */
export function registerDrawaiCanvasRoutes(
  app: Hono,
  store: DrawaiCanvasStore,
  picker?: () => Picker,
  recorder?: TraceRecorder,
): void {
  app.get(`${BASE}/page`, async context => {
    const projectId = context.req.query('projectId') ?? ''
    const target = await pageTarget(store, projectId, context.req.query('path') ?? '')
    return context.newResponse(pageHtml(target, PROJECT_ID_PATTERN.test(projectId) ? projectId : ''), 200, {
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

  // 保存位置：GET 看当前值；POST 换位置（body 不带 dir 时弹系统选目录框）。
  app.get(`${BASE}/root`, async context => context.json({ ok: true, data: { root: await store.root() } }))

  app.post(`${BASE}/root`, async context => {
    const body = (await readJsonBodyOr(context.req.raw, {})) as Record<string, unknown>
    const root = await store.setRoot(await pickDir(picker, body))
    return context.json({ ok: true, data: { root } })
  })

  // 状态查询：外壳用它核对"磁盘上到底存了什么"，不参与画布协议。
  app.get(`${BASE}/status`, async context => {
    const path = context.req.query('path') ?? ''
    if (path.length === 0) throw new DesDesignError('BAD_REQUEST', '缺少画布路径')
    return context.json({ ok: true, data: await store.status(path) })
  })

  app.post(`${BASE}/save`, async context => {
    // 与 drawai 一致：少这个头就是外部程序在打，直接 403。
    // 这两条前置校验**不能 throw**：抛出去会被应用的错误中间件包成 `{error:{code,message}}` 信封，
    // 画布那边 `String(payload.error)` 就只剩 `[object Object]`。必须自己回 drawai 协议的扁平形状。
    if (context.req.header(DRAWAI_HEADER) !== '1') {
      return drawaiJson({ ok: false, error: '缺少画布保存请求头', code: 'FORBIDDEN' }, statusFor('FORBIDDEN'))
    }
    const body = (await readJsonBodyOr(context.req.raw, undefined)) as Record<string, unknown> | undefined
    if (body === undefined || body === null || Array.isArray(body)) {
      return drawaiJson({ ok: false, error: '画布请求体必须是对象', code: 'BAD_REQUEST' }, statusFor('BAD_REQUEST'))
    }

    const action = str(body.action)
    const span = auditWorthy(action)
      ? recorder?.span({ kind: 'artifact', name: 'canvas.save', attrs: { action: action === '' ? 'write' : action, path: str(body.path) } })
      : null
    const started = Date.now()
    try {
      const reply = await saveAction(store, body)
      span?.end({
        status: reply.payload.ok === true ? 'ok' : 'error',
        durationMs: Date.now() - started,
        attrs: {
          revision: str(reply.payload.revision),
          bytes: typeof reply.payload.bytes === 'number' ? reply.payload.bytes : 0,
        },
      })
      return drawaiJson(reply.payload, reply.status)
    } catch (error) {
      const reply = failureReply(error)
      span?.end({
        status: 'error',
        durationMs: Date.now() - started,
        error: { code: str(reply.payload.code), message: str(reply.payload.error) },
      })
      return drawaiJson(reply.payload, reply.status)
    }
  })

  guardMethod(app, `${BASE}/*`, 'GET, POST')
}
