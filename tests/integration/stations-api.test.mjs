/**
 * HTTP 集成：网页/卡片/文字的创建、整体保存、检查、导出与降级。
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

async function withApp(run) {
 const dataDir = await mkdtemp(join(tmpdir(), 'dsd-station-'))
 const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
 const json = async (path, init) => {
  const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
  return { status: response.status, body: await response.json() }
 }
 try {
  await run({ dataDir, json })
 } finally {
  await rm(dataDir, { recursive: true, force: true })
 }
}

const PAGE = {
 kind: 'page',
 web: {
  kind: 'landing', brief: { title: '落地页' },
  outline: [{ pageId: 'p1', title: '首页', path: 'index.html', sections: [] }],
  style: { directionId: 'plain', tokens: {}, components: {} },
  pages: [{ id: 'p1', html: '<h1>你好</h1>', status: 'draft', revision: 1 }],
  assets: [],
 },
}

async function createProject(json, kind, payload) {
 const created = await json('/des-design/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, title: '三工位', payload }) })
 assert.equal(created.status, 201)
 return created.body.data
}

test('网页工程创建带载荷、保存后 revision+1', async () => {
 await withApp(async ({ json }) => {
  const project = await createProject(json, 'page', PAGE)
  assert.equal(project.payload.kind, 'page')
  assert.equal(project.meta.aspect, '16:9')
  const saved = await json(`/des-design/api/projects/${project.meta.id}/payload`, {
   method: 'PATCH', headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ baseRevision: 1, payload: { ...PAGE, web: { ...PAGE.web, pages: [{ id: 'p1', html: '<h1>改</h1>', status: 'draft', revision: 1 }] } } }),
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.data.revision, 2)
 })
})

test('错误载荷与过期版本分别 400/409', async () => {
 await withApp(async ({ json }) => {
  const project = await createProject(json, 'card', { kind: 'card', cards: { aspect: '1:1', groupId: 'g1', cards: [] } })
  const stale = await json(`/des-design/api/projects/${project.meta.id}/payload`, {
   method: 'PATCH', headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ baseRevision: 99, payload: { kind: 'card', cards: { aspect: '1:1', groupId: 'g1', cards: [] } } }),
  })
  assert.equal(stale.status, 409)
  const bad = await json(`/des-design/api/projects/${project.meta.id}/payload`, {
   method: 'PATCH', headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ baseRevision: 1, payload: { kind: 'page', web: {} } }),
  })
  assert.equal(bad.status, 400)
 })
})

test('网页检查出断链，导出被阻断', async () => {
 await withApp(async ({ json }) => {
  const broken = { ...PAGE, web: { ...PAGE.web, pages: [{ id: 'p1', html: '<a href="missing.html">x</a>', status: 'draft', revision: 1 }] } }
  const project = await createProject(json, 'page', broken)
  const report = await json(`/des-design/api/projects/${project.meta.id}/check`, { method: 'POST' })
  assert.equal(report.body.data.ok, false)
  assert.equal(report.body.data.issues[0].code, 'BROKEN_LINK')
  const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, { method: 'POST' })
  assert.equal(exported.status, 400)
 })
})

test('网页导出写出页面文件；卡片导出 HTML 并声明 PNG 降级', async () => {
 await withApp(async ({ dataDir, json }) => {
  const project = await createProject(json, 'page', PAGE)
  const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, { method: 'POST' })
  assert.equal(exported.status, 201)
  assert.equal(exported.body.data.files.length, 2)
  assert.match(exported.body.data.work.entry, /index\.html$/)
  const file = join(dataDir, 'projects', project.meta.id, 'exports', 'page-p1.html')
  assert.match(await readFile(file, 'utf8'), /你好/)

  const card = await createProject(json, 'card', { kind: 'card', cards: { aspect: '3:4', groupId: 'g1', cards: [{ id: 'c1', title: '一', body: '正文', status: 'draft' }] } })
  assert.equal(card.meta.aspect, '4:5')
  const cardExport = await json(`/des-design/api/projects/${card.meta.id}/station/export`, { method: 'POST' })
  assert.equal(cardExport.status, 201)
  assert.match(cardExport.body.data.degraded.join(' '), /PNG/)
 })
})

test('文字工位只写 md，不建工程由客户端决定', async () => {
 await withApp(async ({ dataDir, json }) => {
  const project = await createProject(json, 'text', { kind: 'text', text: { source: '原文', rewritten: '改写', segments: [] } })
  const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, { method: 'POST' })
  assert.equal(exported.status, 201)
  const file = join(dataDir, 'projects', project.meta.id, 'exports', 'document.md')
  assert.equal(await readFile(file, 'utf8'), '改写')
 })
})
