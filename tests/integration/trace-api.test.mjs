/**
 * HTTP 集成：内部追踪接口（P13-2）。
 *
 * 锁三件事：没有 `x-dsh-trace: 1` 时一律 404；带头的查询按 kind 过滤；
 * 产物按事件 id 取元信息，未知 id 也是 404。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'
import { TraceStore } from '../../lib/trace-store.js'
import { TraceRecorder } from '../../lib/trace-recorder.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false }, model: { current: null },
  skills: { ppt: false, page: false, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status'],
}

async function seed(dataDir) {
  const store = new TraceStore(join(dataDir, 'trace'))
  const recorder = new TraceRecorder(store)
  const span = recorder.span({ kind: 'model', name: 'rea.chat', attrs: { provider: 'p', model: 'm' } })
  span.end({ status: 'ok', durationMs: 7, attrs: { tokensIn: 3 } })
  recorder.artifact('ppt.export', 'C:/tmp/deck.html', 128, { projectId: 'p1' })
  await new Promise(resolve => setTimeout(resolve, 80))
  return { store, recorder }
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-trace-api-'))
  const { store, recorder } = await seed(dataDir)
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined }, undefined, undefined, recorder)
  const request = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  const get = (path, headers = {}) => request(path, { headers })
  try {
    await run({ get, request, store })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('缺少 x-dsh-trace 头时按 404 隐藏', async () => {
  await withApp(async ({ get }) => {
    const response = await get('/des-design/api/trace/events')
    assert.equal(response.status, 404)
    const body = await response.json()
    assert.equal(body.ok, false)
    assert.equal(body.error.code, 'NOT_FOUND')
  })
})

test('带头查询：默认升序返回，kind 过滤有效', async () => {
  await withApp(async ({ get }) => {
    const all = await (await get('/des-design/api/trace/events', { 'x-dsh-trace': '1' })).json()
    assert.equal(all.ok, true)
    assert.equal(all.data.total, 3)
    assert.deepEqual(all.data.events.map(event => event.status), ['start', 'ok', 'ok'])

    const artifacts = await (await get('/des-design/api/trace/events?kind=artifact', { 'x-dsh-trace': '1' })).json()
    assert.equal(artifacts.data.events.length, 1)
    assert.equal(artifacts.data.events[0].name, 'ppt.export')
    assert.equal(artifacts.data.events[0].attrs.path, 'C:/tmp/deck.html')
  })
})

test('产物按事件 id 查询；未知 id 404，非 GET 405', async () => {
  await withApp(async ({ get, request }) => {
    const events = await (await get('/des-design/api/trace/events?kind=artifact', { 'x-dsh-trace': '1' })).json()
    const id = events.data.events[0].id
    const hit = await (await get(`/des-design/api/trace/artifacts/${id}`, { 'x-dsh-trace': '1' })).json()
    assert.equal(hit.data.id, id)

    assert.equal((await get('/des-design/api/trace/artifacts/nope', { 'x-dsh-trace': '1' })).status, 404)

    const post = await request('/des-design/api/trace/events', { method: 'POST', headers: { 'x-dsh-trace': '1' } })
    assert.equal(post.status, 405)
  })
})
