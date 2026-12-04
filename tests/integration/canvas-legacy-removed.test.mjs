/**
 * 旧画布（Excalidraw，P8）下线后的守门测试（P31）。
 *
 * 背景：旧画布只留"回看"入口，实际全仓已无调用方，却仍随包携带 8.5 MB 产物。
 * 淘汰时最容易出的两类事故，这里逐条钉住：
 * 1. 旧端点又被人注册回来（体积与信任面一起回涨）；
 * 2. 顺手把 drawai 画布的 `/canvas/drawai/*` 一起删了（画布工位整页失效）。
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

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-canvas-legacy-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const get = path => app.fetch(new Request(`http://127.0.0.1${path}`))
  try {
    await run({ get })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('旧画布端点已下线：页面、bundle、文档读写都不再注册', async () => {
  await withApp(async ({ get }) => {
    const page = await get(`/des-design/api/canvas/page?projectId=${PROJECT}`)
    assert.equal(page.status, 404)

    const bundle = await get('/des-design/api/canvas/bundle.js')
    assert.equal(bundle.status, 404)

    const doc = await get(`/des-design/api/canvas/doc/${PROJECT}`)
    assert.equal(doc.status, 404)
  })
})

test('drawai 画布不受影响：页面与引擎 bundle 仍可访问', async () => {
  await withApp(async ({ get }) => {
    const page = await get('/des-design/api/canvas/drawai/page')
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)

    const bundle = await get('/des-design/api/canvas/drawai/bundle.js')
    assert.equal(bundle.status, 200)
  })
})
