/**
 * HTTP 集成：引擎探测、导出产物、沙箱预览、候选采用与版本冲突。
 *
 * 用内存假引擎写真实文件，覆盖"outputDir 必须是工程目录"与预览版本对齐。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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

function fakeEngine(calls) {
 return {
  probe: async () => ({ ok: true, root: 'D:/fake', packageVersion: '1.0.0', capabilities: { buildDeckAsync: true }, reason: null }),
  build: async ({ outputDir, deck }) => {
   calls.push(outputDir)
   await mkdir(outputDir, { recursive: true })
   const html = join(outputDir, 'deck.html')
   const pptx = join(outputDir, 'deck.pptx')
   const json = join(outputDir, 'deck.json')
   await writeFile(html, `<html><body>${deck.title}</body></html>`)
   await writeFile(pptx, 'pptx')
   await writeFile(json, '{}')
   return { ok: true, files: { html, pptx, json }, quality: { ok: true, errorCount: 0, warningCount: 0 } }
  },
 }
}

async function withApp(run) {
 const dataDir = await mkdtemp(join(tmpdir(), 'dsd-ppt-'))
 const calls = []
 const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined }, fakeEngine(calls))
 const json = async (path, init) => {
  const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
  return { status: response.status, body: await response.json() }
 }
 try {
  await run({ dataDir, calls, json, app })
 } finally {
  await rm(dataDir, { recursive: true, force: true })
 }
}

async function createDeck(json) {
 const created = await json('/des-design/api/projects', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ kind: 'ppt', title: '季度复盘', deck: { aspect: '16:9', slides: [{ id: 's1', layout: 'content', title: '现状' }, { id: 's2', layout: 'kpi', title: '数字' }] } }),
 })
 assert.equal(created.status, 201)
 return created.body.data.meta.id
}

test('导出写到工程 exports，并返回三个文件', async () => {
 await withApp(async ({ dataDir, calls, json }) => {
  const id = await createDeck(json)
  const engine = await json('/des-design/api/engine')
  assert.equal(engine.body.data.ok, true)
  const exported = await json(`/des-design/api/projects/${id}/export`, { method: 'POST' })
  assert.equal(exported.status, 201)
  assert.equal(exported.body.data.files.length, 3)
  assert.equal(calls.length, 1)
  assert.equal(calls[0], join(dataDir, 'projects', id, 'exports'))
  assert.equal(exported.body.data.quality.ok, true)
 })
})

test('预览只给与当前 revision 一致的导出', async () => {
 await withApp(async ({ json, app }) => {
  const id = await createDeck(json)
  const before = await app.fetch(new Request(`http://127.0.0.1/des-design/api/projects/${id}/preview`))
  assert.equal(before.status, 404)
  await json(`/des-design/api/projects/${id}/export`, { method: 'POST' })
  const preview = await app.fetch(new Request(`http://127.0.0.1/des-design/api/projects/${id}/preview`))
  assert.equal(preview.status, 200)
  assert.match(await preview.text(), /季度复盘/)
  assert.match(preview.headers.get('content-security-policy') ?? '', /default-src 'none'/)
 })
})

test('候选 3 个、采用后 revision+1 且版式落库', async () => {
 await withApp(async ({ dataDir, json }) => {
  const id = await createDeck(json)
  const frames = await json(`/des-design/api/projects/${id}/frames`, {
   method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slideId: 's1' }),
  })
  assert.equal(frames.status, 201)
  assert.equal(frames.body.data.items.length, 3)
  const frame = frames.body.data.items[0]
  const adopted = await json(`/des-design/api/projects/${id}/frames/${frame.id}/adopt`, {
   method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 1 }),
  })
  assert.equal(adopted.status, 200)
  assert.equal(adopted.body.data.revision, 2)
  const project = JSON.parse(await readFile(join(dataDir, 'projects', id, 'project.json'), 'utf8'))
  assert.equal(project.deck.slides[0].layout, frame.layout)
 })
})

test('候选采用带过期 baseRevision 返回 409，不部分应用', async () => {
 await withApp(async ({ json }) => {
  const id = await createDeck(json)
  const frames = await json(`/des-design/api/projects/${id}/frames`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  const frame = frames.body.data.items[0]
  const stale = await json(`/des-design/api/projects/${id}/frames/${frame.id}/adopt`, {
   method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseRevision: 99 }),
  })
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'REVISION_CONFLICT')
 })
})

test('缺 baseRevision 返回 400', async () => {
 await withApp(async ({ json }) => {
  const id = await createDeck(json)
  const response = await json(`/des-design/api/projects/${id}/frames/frm-x/adopt`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(response.status, 400)
 })
})
