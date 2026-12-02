/**
 * HTTP 集成：工程 CRUD/ops/409/405、作品库、目录、示例与资产寻址。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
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

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-api-'))
  const app = createDataApp(dataDir, async () => STATUS)
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  const json = async (path, init) => {
    const response = await call(path, init)
    return { status: response.status, body: await response.json() }
  }
  try {
    await run({ dataDir, call, json })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('工程：创建 201、列表、详情、改标题与 409、批 op', async () => {
  await withApp(async ({ json }) => {
    const created = await json('/des-design/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'ppt', title: '季度复盘' }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.data.meta.revision, 1)
    const id = created.body.data.meta.id

    const list = await json(`/des-design/api/projects?kind=ppt&q=复盘`)
    assert.equal(list.body.data.items.length, 1)

    const detail = await json(`/des-design/api/projects/${id}?view=meta`)
    assert.equal(detail.body.data.meta.title, '季度复盘')

    const patched = await json(`/des-design/api/projects/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 1, title: '新标题' }),
    })
    assert.equal(patched.status, 200)
    assert.equal(patched.body.data.revision, 2)

    const conflict = await json(`/des-design/api/projects/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 1, title: '旧' }),
    })
    assert.equal(conflict.status, 409)
    assert.equal(conflict.body.error.code, 'REVISION_CONFLICT')

    const ops = await json(`/des-design/api/projects/${id}/ops`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ baseRevision: 2, ops: [{ type: 'set-title', title: '第三版' }] }),
    })
    assert.equal(ops.status, 200)
    assert.equal(ops.body.data.revision, 3)
  })
})

test('错误路径：未知 id 404、错误方法 405、坏 JSON 400、越权 id 400', async () => {
  await withApp(async ({ call, json }) => {
    const missing = await json('/des-design/api/projects/des-nope123')
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'PROJECT_NOT_FOUND')

    const wrong = await call('/des-design/api/projects', { method: 'PUT' })
    assert.equal(wrong.status, 405)
    assert.match(wrong.headers.get('allow') ?? '', /GET, POST/)

    const bad = await json('/des-design/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
    })
    assert.equal(bad.status, 400)

    const traversal = await json('/des-design/api/projects/..%2F..%2Fsecret?view=meta')
    assert.equal(traversal.status, 400)
  })
})

test('作品库：登记、列表、重定位、移出；entry 缺失标 missing', async () => {
  await withApp(async ({ dataDir, json }) => {
    const workRoot = join(dataDir, 'user-work')
    await mkdir(workRoot, { recursive: true })
    await writeFile(join(workRoot, 'index.html'), '<html></html>', 'utf8')
    const added = await json('/des-design/api/library', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ root: workRoot, entry: 'index.html', title: '作品一', skill: 'page', theme: 'swiss' }),
    })
    assert.equal(added.status, 200)
    const id = added.body.data.id
    const list = await json('/des-design/api/library')
    assert.equal(list.body.data[0].missing, false)
    assert.equal(list.body.data[0].theme, 'swiss')

    const relink = await json(`/des-design/api/library/${id}/relink`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ root: workRoot, entry: 'gone.html' }),
    })
    assert.equal(relink.status, 200)
    assert.equal(relink.body.data.missing, true)

    const removed = await json(`/des-design/api/library/${id}`, { method: 'DELETE' })
    assert.equal(removed.status, 200)
    assert.equal((await json('/des-design/api/library')).body.data.length, 0)
  })
})

test('目录/示例/资产：静态清单与 sha 寻址，任意路径 404', async () => {
  await withApp(async ({ dataDir, call }) => {
    const catalog = await call('/des-design/api/catalog')
    assert.equal(catalog.status, 200)
    const examples = await call('/des-design/api/examples')
    assert.ok((await examples.json()).data.items.length >= 4)

    const sha = 'a'.repeat(64)
    const absent = await call(`/des-design/api/assets/${sha}`)
    assert.equal(absent.status, 404)
    await mkdir(join(dataDir, 'assets'), { recursive: true })
    await writeFile(join(dataDir, 'assets', `${sha}.png`), Buffer.from([137, 80, 78, 71]))
    const hit = await call(`/des-design/api/assets/${sha}`)
    assert.equal(hit.status, 200)
    assert.equal(hit.headers.get('content-type'), 'image/png')

    const wrong = await call('/des-design/api/assets/not-a-sha')
    assert.equal(wrong.status, 400)
  })
})

test('对话计划落稿：接受 deck（含 4:5 画幅与多页），坏页按 BAD_REQUEST', async () => {
  await withApp(async ({ json }) => {
    const deck = {
      title: '上新卡片',
      language: 'zh-CN',
      theme: 'default',
      aspect: '4:5',
      slides: [
        { id: 's1', layout: 'card', title: '新品一' },
        { id: 's2', layout: 'card', title: '新品二' },
      ],
    }
    const created = await json('/des-design/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'card', title: deck.title, source: 'example', deck }),
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.data.meta.aspect, '4:5', '画幅取 deck.aspect')
    assert.equal(created.body.data.meta.slideCount, 2)
    assert.equal(created.body.data.meta.source, 'example')

    const bad = await json('/des-design/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'card', deck: { title: '坏页', slides: ['oops'] } }),
    })
    assert.equal(bad.status, 400)
    assert.equal(bad.body.error.code, 'BAD_REQUEST')

    const empty = await json('/des-design/api/projects', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'ppt', deck: { title: '空', slides: [] } }),
    })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.error.code, 'BAD_REQUEST')
  })
})
