/**
 * drawai 画布网关集成测试（P19）。
 *
 * 锁五件事：空文档可读、写入后能读回、版本不符 409、缺协议头 403、
 * 生成类动作明确 422（不假装成功）；页面与 bundle 可用。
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
    const response = await app.fetch(new Request(`http://127.0.0.1${BASE}/save?projectId=${PROJECT}`, {
      method: 'POST', headers, body: JSON.stringify(body),
    }))
    return { status: response.status, body: await response.json() }
  }
  const get = path => app.fetch(new Request(`http://127.0.0.1${path}`))
  try {
    await run({ dataDir, post, get })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('没画过的工程读到 exists:false，而不是 404', async () => {
  await withApp(async ({ post }) => {
    const read = await post({ action: 'read', path: `${PROJECT}.drawai` })
    assert.equal(read.status, 200)
    assert.equal(read.body.ok, true)
    assert.equal(read.body.exists, false)
    assert.equal(read.body.revision, '')
  })
})

test('写入后能读回，落盘是 .drawai 原生格式', async () => {
  await withApp(async ({ dataDir, post }) => {
    const wrote = await post({ path: `${PROJECT}.drawai`, revision: '', doc: EMPTY })
    assert.equal(wrote.status, 200)
    assert.equal(wrote.body.ok, true)
    assert.match(wrote.body.revision, /^[0-9a-f]{12}$/)

    const read = await post({ action: 'read', path: `${PROJECT}.drawai` })
    assert.equal(read.body.exists, true)
    assert.equal(read.body.revision, wrote.body.revision)
    assert.deepEqual(read.body.doc.nodes, [])

    const text = await readFile(join(dataDir, 'projects', PROJECT, 'canvas', 'drawai', 'document.drawai'), 'utf8')
    const parsed = JSON.parse(text)
    assert.equal(parsed.format, 'dsh-drawai')
    assert.equal(parsed.schemaVersion, 1)
  })
})

test('版本对不上就 409 revision conflict，绝不覆盖', async () => {
  await withApp(async ({ post }) => {
    await post({ path: `${PROJECT}.drawai`, revision: '', doc: EMPTY })
    const stale = await post({ path: `${PROJECT}.drawai`, revision: 'deadbeef0000', doc: EMPTY })
    assert.equal(stale.status, 409)
    assert.equal(stale.body.ok, false)
    assert.equal(stale.body.error.message, 'revision conflict')
  })
})

test('缺 x-drawai-save 头直接 403', async () => {
  await withApp(async ({ post }) => {
    const refused = await post({ action: 'read' }, { 'content-type': 'application/json' })
    assert.equal(refused.status, 403)
    assert.equal(refused.body.error.code, 'FORBIDDEN')
  })
})

test('生成类动作明确 422，不静默成功', async () => {
  await withApp(async ({ post }) => {
    for (const action of ['imagegen-generate', 'media-generate', 'drawing-task-create']) {
      const result = await post({ action })
      assert.equal(result.status, 422, action)
      assert.equal(result.body.error.code, 'OP_UNSUPPORTED')
    }
  })
})

test('页面与 bundle 都可取；页面把工程 id 注入脚本位', async () => {
  await withApp(async ({ get }) => {
    const page = await get(`${BASE}/page?projectId=${PROJECT}`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
    assert.match(await page.text(), new RegExp(`__DSD_CANVAS_PROJECT__="${PROJECT}"`))

    const bundle = await get(`${BASE}/bundle.js`)
    assert.equal(bundle.status, 200)
    assert.match(bundle.headers.get('content-type') ?? '', /text\/javascript/)
    assert.ok((await bundle.text()).length > 0)
  })
})
