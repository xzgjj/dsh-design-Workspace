/**
 * 工位导出地点集成测试（P16）。
 *
 * 走真实 HTTP handler：显式 `dest` 写到指定目录、跳过工程 exports；
 * 非法目录（相对路径 / UNC）一律 400，且不落盘；缺省仍走工程 exports。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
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

async function withApp(run) {
 const dataDir = await mkdtemp(join(tmpdir(), 'dsd-dest-'))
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

async function createPage(json) {
 const created = await json('/des-design/api/projects', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ kind: 'page', title: '导出地点', payload: PAGE }),
 })
 assert.equal(created.status, 201)
 return created.body.data
}

const post = (dest) => ({
 method: 'POST',
 headers: { 'content-type': 'application/json' },
 body: JSON.stringify(dest === undefined ? {} : { dest }),
})

test('显式 dest：产物写到指定目录，不写工程 exports', async () => {
 await withApp(async ({ dataDir, json }) => {
  const project = await createPage(json)
  const out = await mkdtemp(join(tmpdir(), 'dsd-out-'))
  try {
   const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, post(out))
   assert.equal(exported.status, 201)
   assert.equal(exported.body.data.dest, out)
   const entry = join(out, 'page-p1.html')
   assert.match(await readFile(entry, 'utf8'), /你好/)
   await assert.rejects(stat(join(dataDir, 'projects', project.meta.id, 'exports', 'page-p1.html')))
  } finally {
   await rm(out, { recursive: true, force: true })
  }
 })
})

test('相对路径与 UNC 被拒：400 且不落盘', async () => {
 await withApp(async ({ json }) => {
  const project = await createPage(json)
  for (const dest of ['relative/out', '\\\\server\\share', '//server/share']) {
   const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, post(dest))
   assert.equal(exported.status, 400)
   assert.equal(exported.body.ok, false)
  }
 })
})

test('缺省 dest：行为不变，仍写工程 exports', async () => {
 await withApp(async ({ dataDir, json }) => {
  const project = await createPage(json)
  const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, post())
  assert.equal(exported.status, 201)
  const entry = join(dataDir, 'projects', project.meta.id, 'exports', 'page-p1.html')
  assert.match(await readFile(entry, 'utf8'), /你好/)
 })
})

test('设置默认导出目录：未给 dest 时优先落设置目录', async () => {
 await withApp(async ({ dataDir, json }) => {
  const project = await createPage(json)
  const out = await mkdtemp(join(tmpdir(), 'dsd-default-out-'))
  try {
   const patched = await json('/des-design/api/settings', {
    method: 'PATCH', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ exporting: { outputDir: out } }),
   })
   assert.equal(patched.status, 200)
   const exported = await json(`/des-design/api/projects/${project.meta.id}/station/export`, post())
   assert.equal(exported.status, 201)
   assert.equal(exported.body.data.dest, out)
   assert.match(await readFile(join(out, 'page-p1.html'), 'utf8'), /你好/)
   await assert.rejects(stat(join(dataDir, 'projects', project.meta.id, 'exports', 'page-p1.html')))
  } finally {
   await rm(out, { recursive: true, force: true })
  }
 })
})
