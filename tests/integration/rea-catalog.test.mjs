/**
 * HTTP 集成：vendor rea 0.2.2 的能力表与模型目录形状。
 *
 * 回归来源（P13-1）：
 * 1. 上游 0.2.2 给 `/catalog` 增加了必填的 `capabilities`（formats/providers），
 *    设计域必须返回结构合法的空表，而不是省略字段；
 * 2. `/models` 在没有 provider 目录时给 `current:null + providers:[]`，
 *    不能假装有默认模型。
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
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-rea-catalog-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async path => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`))
    return { status: response.status, body: await response.json() }
  }
  try {
    await run({ json })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('catalog 带结构合法的空能力表（上游 0.2.2 起 capabilities 必填）', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/catalog')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    const view = body.data
    assert.equal(view.generatedFor, 'des-design')
    assert.deepEqual(view.families, [])
    assert.ok(Array.isArray(view.capabilities.formats))
    assert.ok(Array.isArray(view.capabilities.providers))
    assert.equal(view.capabilities.formats.length, 0)
    assert.equal(view.capabilities.providers.length, 0)
  })
})

test('models 无提供方时如实给 current:null，不伪造默认模型', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/models')
    assert.equal(status, 200)
    const view = body.data
    assert.equal(view.current, null)
    assert.deepEqual(view.providers, [])
  })
})
