/**
 * drawai 画布网关集成测试（P19）。
 *
 * 锁七件事：没有目标也能开页（不卡住）、按路径读写、新建落在保存位置、重名不覆盖、
 * 版本不符 409、缺协议头 403、生成类动作 422；保存位置可读可换。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false }, model: { current: null },
  skills: { ppt: false, page: false, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status'],
}

const PROJECT = 'des-canvas1'
const BASE = '/des-design/api/canvas/drawai'
const HEADERS = { 'content-type': 'application/json', 'x-drawai-save': '1' }
const EMPTY = {
  version: 2, revision: '', meta: {},
  nodes: [], edges: [],
  layers: [{ id: '1', name: '第 1 页', visible: true, locked: false }],
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-drawai-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const post = async (body, headers = HEADERS) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${BASE}/save`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }))
    return { status: response.status, body: await response.json() }
  }
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const get = path => app.fetch(new Request(`http://127.0.0.1${path}`))
  try {
    await run({ dataDir, post, json, get })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('没有目标的页面照样能开（显示新建/打开空态，不卡住）', async () => {
  await withApp(async ({ get }) => {
    const page = await get(`${BASE}/page`)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.match(html, /__DSD_CANVAS_TARGET__=""/)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
  })
})

test('带工程 id 的页面直出该工程画布路径', async () => {
  await withApp(async ({ get }) => {
    const page = await get(`${BASE}/page?projectId=${PROJECT}`)
    const html = await page.text()
    assert.match(html, new RegExp(`${PROJECT}[^"]*"`))
  })
})

test('页面带菜单输入框兼容层：深色菜单里的默认文件名要看得见', async () => {
  await withApp(async ({ get }) => {
    const html = await (await get(`${BASE}/page`)).text()
    // vendor 把 .drawai-edit 的 color:#000 复用到了深色菜单面板，黑字压黑底 → 必须补前景色。
    assert.match(html, /\.drawai-docmenu \.doc-menu-input\s*\{[^}]*color:\s*#E8ECF4/)
    assert.match(html, /\.drawai-docmenu \.doc-menu-input::placeholder\s*\{[^}]*color:/)
    // 只能改菜单输入框，不能把画布里的内联编辑一起改掉。
    assert.doesNotMatch(html, /\.drawai-edit\s*\{[^}]*color:/)
  })
})

test('新建落在保存位置；重名不覆盖；随后能按路径写回并读回', async () => {
  await withApp(async ({ dataDir, post }) => {
    const created = await post({ action: 'create', sessionId: 'des-design-canvas', name: '画布A' })
    assert.equal(created.status, 200)
    assert.equal(created.body.ok, true)
    const path = created.body.path
    assert.ok(path.startsWith(join(dataDir, 'canvas-files')))

    const again = await post({ action: 'create', name: '画布A' })
    assert.equal(again.body.ok, false)
    assert.equal(again.body.exists, true)

    const opened = await post({ action: 'read', path })
    assert.equal(opened.body.exists, true)
    const wrote = await post({ path, revision: opened.body.revision, doc: EMPTY })
    assert.equal(wrote.status, 200)
    assert.match(wrote.body.revision, /^[0-9a-f]{12}$/)

    const read = await post({ action: 'read', path })
    assert.equal(read.body.exists, true)
    assert.deepEqual(read.body.doc.nodes, [])

    const listed = await post({ action: 'list' })
    assert.deepEqual(listed.body.files, ['画布A.drawai'])

    const text = await readFile(path, 'utf8')
    assert.equal(JSON.parse(text).format, 'dsh-drawai')
  })
})

test('版本对不上就 409 revision conflict，绝不覆盖', async () => {
  await withApp(async ({ post }) => {
    const created = await post({ action: 'create', name: '冲突' })
    const path = created.body.path
    const opened = await post({ action: 'read', path })
    await post({ path, revision: opened.body.revision, doc: EMPTY })
    const stale = await post({ path, revision: 'deadbeef0000', doc: EMPTY })
    assert.equal(stale.status, 409)
    // P29：错误回执改成 vendor 认的字符串 error + 我方 code，画布不会显示 [object Object]。
    assert.equal(stale.body.error, 'revision conflict')
    assert.equal(stale.body.code, 'REVISION_CONFLICT')
  })
})

test('路径越界与非 .drawai 一律 400', async () => {
  await withApp(async ({ post }) => {
    for (const path of ['../../etc/passwd', 'a.txt']) {
      const refused = await post({ action: 'read', path })
      assert.equal(refused.status, 400, path)
    }
  })
})

test('缺 x-drawai-save 头直接 403', async () => {
  await withApp(async ({ post }) => {
    const refused = await post({ action: 'read' }, { 'content-type': 'application/json' })
    assert.equal(refused.status, 403)
    assert.equal(refused.body.error, '缺少画布保存请求头')
    assert.equal(refused.body.code, 'FORBIDDEN')
  })
})

test('生成类动作明确 422，不静默成功', async () => {
  await withApp(async ({ post }) => {
    for (const action of ['imagegen-generate', 'media-generate', 'drawing-task-create']) {
      const result = await post({ action })
      assert.equal(result.status, 422, action)
      assert.equal(result.body.code, 'OP_UNSUPPORTED')
      assert.match(result.body.error, /未启用该画布动作/)
    }
  })
})

test('保存位置可读可换；换成不存在的目录被拒', async () => {
  await withApp(async ({ dataDir, json }) => {
    const before = await json(`${BASE}/root`)
    assert.equal(before.body.ok, true)
    assert.ok(before.body.data.root.startsWith(dataDir))

    const dir = await mkdtemp(join(tmpdir(), 'dsd-where-'))
    const changed = await json(`${BASE}/root`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dir }),
    })
    assert.equal(changed.body.ok, true)
    assert.equal(changed.body.data.root, dir)

    const refused = await json(`${BASE}/root`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dir: join(dir, 'missing') }),
    })
    assert.equal(refused.status, 400)
    await rm(dir, { recursive: true, force: true })
  })
})

test('bundle 可取', async () => {
  await withApp(async ({ get }) => {
    const bundle = await get(`${BASE}/bundle.js`)
    assert.equal(bundle.status, 200)
    assert.match(bundle.headers.get('content-type') ?? '', /text\/javascript/)
  })
})
