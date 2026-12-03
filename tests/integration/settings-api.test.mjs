/**
 * 设置 API 集成测试（P6 F4）：设置域页签读写的两条路由。
 *
 * 锁三件事：首次读给默认值、PATCH 只改提到的那组、坏值静默回落。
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

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-settings-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const patch = body => json('/des-design/api/settings', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    await run({ json, patch })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('首次读设置给四组默认值', async () => {
  await withApp(async ({ json }) => {
    const result = await json('/des-design/api/settings')
    assert.equal(result.status, 200)
    assert.equal(result.body.ok, true)
    assert.equal(result.body.data.saveRoot, '')
    assert.equal(result.body.data.design.pageStyle, 'editorial')
    assert.equal(result.body.data.exporting.format, 'html')
    assert.equal(result.body.data.webDelivery, 'tab')
  })
})

test('PATCH 只改提到的那组，其余保持原值并可回读', async () => {
  await withApp(async ({ json, patch }) => {
    const saved = await patch({ design: { density: 'compact' } })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.data.design.density, 'compact')
    assert.equal(saved.body.data.design.pageStyle, 'editorial')

    const read = await json('/des-design/api/settings')
    assert.equal(read.body.data.design.density, 'compact')
  })
})

test('坏值被静默丢弃，不把 400 甩给设置页', async () => {
  await withApp(async ({ json, patch }) => {
    const saved = await patch({ design: { pageStyle: 'neon' }, webDelivery: 'popup' })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.data.design.pageStyle, 'editorial')
    assert.equal(saved.body.data.webDelivery, 'tab')

    const read = await json('/des-design/api/settings')
    assert.equal(read.body.data.design.pageStyle, 'editorial')
  })
})
