/**
 * 网页产物直出路由（P7）：右侧页签用同源 iframe 加载它。
 *
 * 断言：正常页返回 text/html 且不缓存；缺页 404；非法文件名与非法 id 400。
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

const PROJECT = 'des-abc123'

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-page-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const call = async path => app.fetch(new Request(`http://127.0.0.1${path}`))
  try {
    await run({ dataDir, call })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('已生成的 page.html 原文直出，且带 no-store', async () => {
  await withApp(async ({ dataDir, call }) => {
    const dir = join(dataDir, 'projects', PROJECT, 'exports')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'page.html'), '<!doctype html><h1>落地页</h1>', 'utf8')

    const response = await call(`/des-design/api/projects/${PROJECT}/page/page.html`)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type') ?? '', /text\/html/)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(await response.text(), /落地页/)
  })
})

test('缺页 404；非法文件名与非法 id 400', async () => {
  await withApp(async ({ call }) => {
    const missing = await call(`/des-design/api/projects/${PROJECT}/page/page.html`)
    assert.equal(missing.status, 404)

    const traversal = await call(`/des-design/api/projects/${PROJECT}/page/..%2Fsecret.html`)
    assert.equal(traversal.status, 400)

    const wrongExt = await call(`/des-design/api/projects/${PROJECT}/page/page.txt`)
    assert.equal(wrongExt.status, 400)

    const badId = await call('/des-design/api/projects/BAD/page/page.html')
    assert.equal(badId.status, 400)
  })
})
