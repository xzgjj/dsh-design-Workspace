/**
 * 画布 API 集成测试（P8）。
 *
 * 锁四件事：空画布可读、保存后能读回、形状/体积非法直接拒绝、
 * 画布页只把合法工程 id 拼进脚本（不合法就置空）。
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

const PROJECT = 'des-canvas1'

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-canvas-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const put = body => json(`/des-design/api/canvas/doc/${PROJECT}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    await run({ dataDir, json, put })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('没画过的工程读到空画布，而不是 404', async () => {
  await withApp(async ({ json }) => {
    const result = await json(`/des-design/api/canvas/doc/${PROJECT}`)
    assert.equal(result.status, 200)
    assert.equal(result.body.ok, true)
    assert.deepEqual(result.body.data.elements, [])
    assert.deepEqual(result.body.data.appState, {})
  })
})

test('保存后再读回同一份元素与状态', async () => {
  await withApp(async ({ json, put }) => {
    const saved = await put({ elements: [{ id: 'r1', type: 'rectangle' }], appState: { viewBackgroundColor: '#fff' } })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.ok, true)

    const read = await json(`/des-design/api/canvas/doc/${PROJECT}`)
    assert.equal(read.body.data.elements.length, 1)
    assert.equal(read.body.data.appState.viewBackgroundColor, '#fff')
    assert.equal(typeof read.body.data.updatedAt, 'string')
  })
})

test('elements 不是数组或工程 id 非法时给 400，不落盘', async () => {
  await withApp(async ({ json, put }) => {
    const badShape = await put({ elements: 'nope' })
    assert.equal(badShape.status, 400)
    assert.equal(badShape.body.error.code, 'BAD_REQUEST')

    const badId = await json('/des-design/api/canvas/doc/not-a-project')
    assert.equal(badId.status, 400)
    assert.equal(badId.body.error.code, 'BAD_REQUEST')

    // 失败后仍应是空画布，说明没有写出半截文件。
    const read = await json(`/des-design/api/canvas/doc/${PROJECT}`)
    assert.deepEqual(read.body.data.elements, [])
  })
})

test('画布页只把合法工程 id 拼进脚本参数位', async () => {
  await withApp(async ({ dataDir }) => {
    const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
    const ok = await app.fetch(new Request(`http://127.0.0.1/des-design/api/canvas/page?projectId=${PROJECT}`))
    assert.equal(ok.status, 200)
    assert.match(ok.headers.get('content-type') ?? '', /text\/html/)
    const html = await ok.text()
    assert.match(html, new RegExp(`window.__DSD_CANVAS_PROJECT__="${PROJECT}"`))
    assert.match(html, /bundle\.js/)

    const bad = await app.fetch(new Request('http://127.0.0.1/des-design/api/canvas/page?projectId=%22%3E%3Cscript%3E'))
    const badHtml = await bad.text()
    assert.match(badHtml, /window\.__DSD_CANVAS_PROJECT__=""/)
    assert.doesNotMatch(badHtml, /<script>alert/)
  })
})
