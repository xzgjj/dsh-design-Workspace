/**
 * 画布保存闭环的集成测试（P29）。
 *
 * 从 HTTP 面钉住"重开可验证"的每一环：状态查询、只新建不覆盖、并发两写一胜、
 * 回退保页码、备份轮换顺序、工程内新建与 last.json；不碰 vendor 的文档语义。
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

const BASE = '/des-design/api/canvas/drawai'
const HEADERS = { 'content-type': 'application/json', 'x-drawai-save': '1' }
const PROJECT = 'des-p29close'

const EMPTY = {
  version: 2, revision: '', meta: {},
  nodes: [], edges: [],
  layers: [{ id: '1', name: '第 1 页', visible: true, locked: false }],
}

/** 一份"第 n 版"的可辨识文档：靠 layer 名字区分内容，才能断言备份里到底是哪一版。 */
const docOf = title => ({ ...EMPTY, layers: [{ id: '1', name: title, visible: true, locked: false }] })

/** 落盘文件是 `{pages:[{doc}]}` 的包裹格式；断言"哪一版"要拆到这一层。 */
function layerNameOf(text) {
  return JSON.parse(text).pages[0].doc.layers[0].name
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-p29-'))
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

test('状态查询：能核对版本/字节/页码/可回退，写一次后版本会变', async () => {
  await withApp(async ({ json, post }) => {
    const created = await post({ action: 'create', name: '状态' })
    const path = created.body.path

    const before = await json(`${BASE}/status?path=${encodeURIComponent(path)}`)
    assert.equal(before.status, 200)
    assert.equal(before.body.ok, true)
    assert.equal(before.body.data.exists, true)
    assert.match(before.body.data.revision, /^[0-9a-f]{12}$/)
    // 新建只写了一份空文档，还没有上一版可回退。
    assert.equal(before.body.data.canRevert, false)
    assert.equal(before.body.data.page, 0)

    const read = await post({ action: 'read', path })
    const wrote = await post({ path, revision: read.body.revision, doc: docOf('第一版'), page: 0 })
    assert.equal(wrote.body.ok, true)

    const after = await json(`${BASE}/status?path=${encodeURIComponent(path)}`)
    assert.equal(after.body.data.exists, true)
    assert.equal(after.body.data.revision, wrote.body.revision)
    assert.match(after.body.data.revision, /^[0-9a-f]{12}$/)
    assert.ok(after.body.data.bytes > 0)
    assert.ok(after.body.data.mtime > 0)
    assert.equal(after.body.data.page, 0)
    // 第一次写之后已经有上一版可回退。
    assert.equal(after.body.data.canRevert, true)
  })
})

test('缺 path 的状态查询是 400，不返回 undefined 骗外壳', async () => {
  await withApp(async ({ json }) => {
    const refused = await json(`${BASE}/status`)
    assert.equal(refused.status, 400)
    assert.equal(refused.body.ok, false)
  })
})

test('createOnly（另存为）遇到已存在目标如实报 exists，不改旧文件', async () => {
  await withApp(async ({ post }) => {
    const created = await post({ action: 'create', name: '另存为' })
    const path = created.body.path
    const read = await post({ action: 'read', path })
    await post({ path, revision: read.body.revision, doc: docOf('原件') })

    const refused = await post({ path, revision: '', doc: docOf('新内容'), createOnly: true })
    assert.equal(refused.status, 200)
    assert.equal(refused.body.ok, false)
    assert.equal(refused.body.exists, true)

    const again = await post({ action: 'read', path })
    assert.equal(again.body.doc.layers[0].name, '原件')
  })
})

test('同一路径两个并发保存：只可能一个成功，另一个 409，绝不静默覆盖', async () => {
  await withApp(async ({ post }) => {
    const created = await post({ action: 'create', name: '并发' })
    const path = created.body.path
    const revision = (await post({ action: 'read', path })).body.revision

    // 两次都拿着同一个基准版本：按顺序串行化后，第二次必须看见版本已变。
    const results = await Promise.all([
      post({ path, revision, doc: docOf('A') }),
      post({ path, revision, doc: docOf('B') }),
    ])
    const ok = results.filter(result => result.body.ok === true)
    const conflict = results.filter(result => result.status === 409)
    assert.equal(ok.length, 1)
    assert.equal(conflict.length, 1)
    assert.equal(conflict[0].body.error, 'revision conflict')

    const read = await post({ action: 'read', path })
    // 落盘的只能是其中一份，不会出现"两次都写"的第三种结果。
    assert.ok(['A', 'B'].includes(read.body.doc.layers[0].name))
  })
})

test('备份轮换：写到第二版时 .bak 是上一版；写入失败不动 .bak', async () => {
  await withApp(async ({ post }) => {
    const created = await post({ action: 'create', name: '备份' })
    const path = created.body.path

    const r0 = (await post({ action: 'read', path })).body.revision
    await post({ path, revision: r0, doc: docOf('v1') })
    assert.equal(layerNameOf(await readFile(`${path}.bak`, 'utf8')), '备份')

    const r1 = (await post({ action: 'read', path })).body.revision
    await post({ path, revision: r1, doc: docOf('v2') })
    assert.equal(layerNameOf(await readFile(`${path}.bak`, 'utf8')), 'v1')

    // 版本过期的一次写：失败后 .bak 仍是 v1，不会被"当前版"冲掉。
    const stale = await post({ path, revision: 'deadbeefcafe', doc: docOf('v3') })
    assert.equal(stale.status, 409)
    assert.equal(layerNameOf(await readFile(`${path}.bak`, 'utf8')), 'v1')
    assert.equal(layerNameOf(await readFile(path, 'utf8')), 'v2')
  })
})

test('多页画布：回退内容回到上一版，但页码保留当前页（不跳回第一页）', async () => {
  await withApp(async ({ dataDir, json, post }) => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const root = join(dataDir, 'canvas-files')
    await mkdir(root, { recursive: true })
    const path = join(root, '多页.drawai')
    // 手写一份两页文档：`buildCanvas` 只会造一页，多页形态（导入 mxfile）只能这样构造。
    const page = name => ({ id: `p-${name}`, name, doc: docOf(name) })
    await writeFile(path, JSON.stringify({
      format: 'dsh-drawai', schemaVersion: 1, id: 'proj-multi',
      pages: [page('页1'), page('页2')],
    }), 'utf8')

    const r0 = (await post({ action: 'read', path })).body.revision
    const wrote = await post({ path, revision: r0, doc: docOf('乙'), page: 1 })
    assert.equal(wrote.body.ok, true)

    const reverted = await post({ action: 'revert', path })
    assert.equal(reverted.status, 200)
    assert.equal(reverted.body.ok, true)
    assert.equal(reverted.body.absolute, path)

    const status = await json(`${BASE}/status?path=${encodeURIComponent(path)}`)
    // 回退的是内容，不是"用户在哪一页"：页码必须留在第 2 页。
    assert.equal(status.body.data.page, 1)
    assert.equal(status.body.data.revision, reverted.body.revision)

    const raw = JSON.parse(await readFile(path, 'utf8'))
    assert.equal(raw.pages[1].doc.layers[0].name, '页2')
    assert.equal(raw.pages[0].doc.layers[0].name, '页1')
  })
})

test('没有上一版时回退是 404，不造空文档冒充', async () => {
  await withApp(async ({ json, post }) => {
    const root = (await json(`${BASE}/root`)).body.data.root
    const path = join(root, '从未写过.drawai')
    const refused = await post({ action: 'revert', path })
    assert.equal(refused.status, 404)
    assert.equal(refused.body.code, 'NOT_FOUND')
  })
})

test('工程内新建落工程目录，并写 last.json；重开页回到那一份', async () => {
  await withApp(async ({ dataDir, get, post }) => {
    const created = await post({ action: 'create', name: '工程画布', projectId: PROJECT })
    const path = created.body.path
    assert.equal(path, join(dataDir, 'projects', PROJECT, 'canvas', 'drawai', '工程画布.drawai'))

    const last = JSON.parse(await readFile(join(dataDir, 'projects', PROJECT, 'canvas', 'drawai', 'last.json'), 'utf8'))
    assert.equal(last.path, path)

    const page = await get(`${BASE}/page?projectId=${PROJECT}`)
    const html = await page.text()
    // 目标路径与工程 id 都是 JSON 字面量注入，按序列化结果比对，不手写正则转义。
    assert.ok(html.includes(`__DSD_CANVAS_TARGET__=${JSON.stringify(path)}`))
    assert.ok(html.includes(`__DSD_CANVAS_PROJECT__="${PROJECT}"`))
  })
})

test('没有工程时新建落保存位置（current root），不越界', async () => {
  await withApp(async ({ json, post }) => {
    const root = (await json(`${BASE}/root`)).body.data.root
    const created = await post({ action: 'create', name: '散图' })
    assert.equal(created.body.path, join(root, '散图.drawai'))
  })
})

test('坏文件如实报错（不是"没画过"），前端能看见原因', async () => {
  await withApp(async ({ dataDir, post }) => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const root = join(dataDir, 'canvas-files')
    await mkdir(root, { recursive: true })
    const path = join(root, '坏文件.drawai')
    await writeFile(path, '{ 这不是 json', 'utf8')
    const broken = await post({ action: 'read', path })
    assert.equal(broken.status, 400)
    assert.equal(broken.body.code, 'BAD_REQUEST')
    assert.match(broken.body.error, /画布文档无法解析/)
  })
})
