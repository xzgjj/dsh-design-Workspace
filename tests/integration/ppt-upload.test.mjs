/**
 * 集成：文件选择器上传导入（P33）。
 *
 * 覆盖三条：office 文档走剖析建工程、扩展名不支持直接拒、超过 24 MiB 拒；
 * 假引擎只提供 `extractOfficeSource`，断言"只解析不落工程"的分工没被破坏。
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

function fakeEngine(calls) {
 return {
  probe: async () => ({ ok: true, root: 'D:/fake', packageVersion: '1.0.0', capabilities: {}, reason: null }),
  absorbOffice: async input => {
   calls.push(input)
   return { ok: true, title: '季度复盘', slides: [{ id: 's1', layout: 'kpi', title: '营收 1.2 亿' }, { id: 's2', layout: 'bullets', title: '下一步', bullets: ['招人'] }] }
  },
  importPptxDeck: async input => {
   calls.push(input)
   return { ok: true }
  },
 }
}

async function withApp(run) {
 const dataDir = await mkdtemp(join(tmpdir(), 'dsd-upload-'))
 const calls = []
 const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined }, fakeEngine(calls))
 const upload = async (name, bytes) => {
  const response = await app.fetch(new Request(`http://127.0.0.1/des-design/api/projects/import/upload?name=${encodeURIComponent(name)}`, {
   method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes,
  }))
  return { status: response.status, body: await response.json() }
 }
 try {
  await run({ dataDir, calls, upload })
 } finally {
  await rm(dataDir, { recursive: true, force: true })
 }
}

test('上传 xlsx：剖析成页面后落一个可打开的 ppt 工程', async () => {
 await withApp(async ({ calls, upload }) => {
  const result = await upload('营收.xlsx', new Uint8Array([1, 2, 3]))
  assert.equal(result.status, 201)
  assert.equal(result.body.ok, true)
  assert.equal(result.body.data.meta.kind, 'ppt')
  assert.equal(result.body.data.meta.title, '季度复盘')
  assert.equal(calls.length, 1)
  // 只把临时文件路径交给引擎，不把原始文件名透出去。
  assert.match(calls[0].filePath, /imports[\\/]up-/u)
 })
})

test('上传不支持的扩展名与空文件都拒', async () => {
 await withApp(async ({ upload }) => {
  const bad = await upload('恶意.exe', new Uint8Array([1]))
  assert.equal(bad.status, 400)
  assert.equal(bad.body.error.code, 'BAD_REQUEST')
  const empty = await upload('空.xlsx', new Uint8Array())
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error.code, 'BAD_REQUEST')
 })
})

test('超过 24 MiB 返回 413', async () => {
 await withApp(async ({ upload }) => {
  const big = await upload('大.pdf', new Uint8Array(24 * 1024 * 1024 + 1))
  assert.equal(big.status, 413)
  assert.equal(big.body.error.code, 'PAYLOAD_TOO_LARGE')
 })
})
