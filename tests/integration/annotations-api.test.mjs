/**
 * 批注 API 集成测试（P7）。
 *
 * 锁住用户明确的两条交互语义：
 * 1. "批注一次就自动记录一点"——每次 POST 立即产出一条，编号单调递增；
 * 2. "框选与点选是两种明确模式"——点选宽高强制归零，框选必须非空矩形。
 *
 * 另含错误路径：mode 非法、坐标越界、page 穿越、删除不存在。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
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

const PROJECT = 'des-abc123'
const PAGE = 'page.html'

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-anno-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const post = body => json('/des-design/api/annotations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    await run({ dataDir, json, post })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('每次批注立即落一条，编号自增且不回收', async () => {
  await withApp(async ({ post, json }) => {
    const point = await post({
      projectId: PROJECT, page: PAGE, mode: 'point',
      anchor: { box: { x: 0.2, y: 0.4, w: 0, h: 0 }, selector: 'h2', text: '方案要点' },
      note: '这里标题太长',
    })
    assert.equal(point.status, 201)
    assert.equal(point.body.ok, true)
    assert.equal(point.body.data.seq, 1)
    assert.equal(point.body.data.mode, 'point')

    const region = await post({
      projectId: PROJECT, page: PAGE, mode: 'region',
      anchor: { box: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 } },
      note: '',
    })
    assert.equal(region.status, 201)
    assert.equal(region.body.data.seq, 2)

    const list = await json(`/des-design/api/annotations?projectId=${PROJECT}&page=${PAGE}`)
    assert.equal(list.status, 200)
    assert.equal(list.body.data.items.length, 2)
    assert.equal(list.body.data.nextSeq, 3)
  })
})

test('点选忽略宽高；框选必须有非空矩形', async () => {
  await withApp(async ({ post }) => {
    const point = await post({
      projectId: PROJECT, page: PAGE, mode: 'point',
      anchor: { box: { x: 0.5, y: 0.5, w: 0.3, h: 0.3 } },
    })
    assert.equal(point.status, 201)
    assert.deepEqual(point.body.data.anchor.box, { x: 0.5, y: 0.5, w: 0, h: 0 })

    const empty = await post({
      projectId: PROJECT, page: PAGE, mode: 'region',
      anchor: { box: { x: 0.5, y: 0.5, w: 0, h: 0 } },
    })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.error.code, 'BAD_REQUEST')
  })
})

test('非法 mode、越界坐标、穿越 page 一律 400', async () => {
  await withApp(async ({ post }) => {
    const badMode = await post({ projectId: PROJECT, page: PAGE, mode: 'lasso', anchor: { box: { x: 0, y: 0, w: 1, h: 1 } } })
    assert.equal(badMode.status, 400)

    const outOfRange = await post({ projectId: PROJECT, page: PAGE, mode: 'point', anchor: { box: { x: 1.2, y: 0, w: 0, h: 0 } } })
    assert.equal(outOfRange.status, 400)

    const traversal = await post({ projectId: PROJECT, page: '../secret.html', mode: 'point', anchor: { box: { x: 0, y: 0, w: 0, h: 0 } } })
    assert.equal(traversal.status, 400)

    const badProject = await post({ projectId: '../x', page: PAGE, mode: 'point', anchor: { box: { x: 0, y: 0, w: 0, h: 0 } } })
    assert.equal(badProject.status, 400)
  })
})

test('删除存在的批注成功，删第二次 404', async () => {
  await withApp(async ({ post, json }) => {
    const created = await post({ projectId: PROJECT, page: PAGE, mode: 'point', anchor: { box: { x: 0, y: 0, w: 0, h: 0 } } })
    const id = created.body.data.id
    const first = await json(`/des-design/api/annotations?projectId=${PROJECT}&page=${PAGE}&id=${id}`, { method: 'DELETE' })
    assert.equal(first.status, 200)
    assert.equal(first.body.data.removed, true)
    const second = await json(`/des-design/api/annotations?projectId=${PROJECT}&page=${PAGE}&id=${id}`, { method: 'DELETE' })
    assert.equal(second.status, 404)
    assert.equal(second.body.error.code, 'NOT_FOUND')
  })
})

test('说明超长拒收，避免单文件无限膨胀', async () => {
  await withApp(async ({ post }) => {
    const long = await post({
      projectId: PROJECT, page: PAGE, mode: 'point',
      anchor: { box: { x: 0, y: 0, w: 0, h: 0 } },
      note: 'x'.repeat(2001),
    })
    assert.equal(long.status, 400)
    assert.equal(long.body.error.code, 'BAD_REQUEST')
  })
})

test('预置样例页可批注：固定工程量 des-sample + 样例文件名', async () => {
  await withApp(async ({ post, json }) => {
    const created = await post({
      projectId: 'des-sample', page: 'swiss-demo.html', mode: 'region',
      anchor: { box: { x: 0.1, y: 0.2, w: 0.3, h: 0.1 }, text: '结论先行' },
      note: '结论应更短',
    })
    assert.equal(created.status, 201)
    const listed = await json('/des-design/api/annotations?projectId=des-sample&page=swiss-demo.html')
    assert.equal(listed.status, 200)
    assert.equal(listed.body.data.items.length, 1)
    assert.equal(listed.body.data.items[0].page, 'swiss-demo.html')
  })
})

test('不支持的方法返回 405，不落 404', async () => {
  await withApp(async ({ json }) => {
    const put = await json('/des-design/api/annotations', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(put.status, 405)
  })
})
