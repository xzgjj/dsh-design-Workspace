/**
 * 生图接入与资源规划集成测试（P11）：`/media`、`/media/probe`、`/plan/assets`。
 *
 * 锁四件事：默认关闭、密钥只回 hasKey、空串不覆盖既有密钥、clearKey 才删；
 * 资源盘点按"有本地图 → 可产图 → 问用户"三档给出建议。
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

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-media-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const post = (path, body) => json(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  const patch = body => json('/des-design/api/media', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  try {
    await run({ dataDir, json, post, patch })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('首次读生图配置：默认关闭，且不带明文密钥', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/media')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.equal(body.data.enabled, false)
    assert.equal(body.data.protocol, 'openai')
    assert.equal(body.data.hasKey, false)
    assert.equal('apiKey' in body.data, false)
  })
})

test('写密钥后只回 hasKey；空串与缺省字段都不改密钥', async () => {
  await withApp(async ({ patch, json }) => {
    const saved = await patch({ apiKey: 'sk-test-123', model: 'gpt-image-1', enabled: true })
    assert.equal(saved.body.data.hasKey, true)
    assert.equal(saved.body.data.model, 'gpt-image-1')
    // 空串语义 = 不改。
    const kept = await patch({ apiKey: '' })
    assert.equal(kept.body.data.hasKey, true)
    // 只有 clearKey 才删。
    const cleared = await patch({ clearKey: true })
    assert.equal(cleared.body.data.hasKey, false)
    const read = await json('/des-design/api/media')
    assert.equal(read.body.data.enabled, true)
  })
})

test('探活逐项检查：缺模型/缺密钥要说清是哪一项', async () => {
  await withApp(async ({ patch, post }) => {
    await patch({ enabled: true, baseUrl: 'https://api.example.com/v1', model: 'gpt-image-1' })
    const noKey = await post('/des-design/api/media/probe')
    assert.equal(noKey.body.data.ok, false)
    assert.equal(noKey.body.data.checks.key, false)
    assert.match(noKey.body.data.reason, /key/)

    await patch({ apiKey: 'sk-x' })
    const ready = await post('/des-design/api/media/probe')
    assert.equal(ready.body.data.ok, true)
    assert.equal(ready.body.data.reason, null)
  })
})

test('资源规划：无工程无图且未接入生图时建议问用户', async () => {
  await withApp(async ({ post }) => {
    const { body } = await post('/des-design/api/plan/assets', {})
    assert.equal(body.data.recommendation, 'ask-user')
    assert.deepEqual(body.data.localImages, [])
    assert.equal(body.data.canGenerate, false)
  })
})

test('资源规划：工程 assets 里有图就优先复用', async () => {
  await withApp(async ({ dataDir, post, patch }) => {
    const projectId = 'des-media01'
    const assets = join(dataDir, 'projects', projectId, 'assets')
    await mkdir(assets, { recursive: true })
    await writeFile(join(assets, 'cover.png'), 'x')
    await writeFile(join(assets, 'notes.txt'), 'x')
    const { body } = await post('/des-design/api/plan/assets', { projectId })
    assert.equal(body.data.recommendation, 'use-local')
    assert.equal(body.data.localImages.length, 1)
    assert.equal(body.data.localImages[0].name, 'cover.png')

    await patch({ enabled: true, baseUrl: 'https://api.example.com/v1', model: 'gpt-image-1', apiKey: 'sk-x' })
    const again = await post('/des-design/api/plan/assets', { projectId })
    assert.equal(again.body.data.canGenerate, true)
    assert.equal(again.body.data.recommendation, 'use-local')
  })
})

test('资源规划：无本地图但生图可用时建议直接生成', async () => {
  await withApp(async ({ post, patch }) => {
    await patch({ enabled: true, baseUrl: 'https://api.example.com/v1', model: 'gpt-image-1', apiKey: 'sk-x' })
    const { body } = await post('/des-design/api/plan/assets', {})
    assert.equal(body.data.recommendation, 'generate')
    assert.equal(body.data.canGenerate, true)
  })
})

test('来源/协议不在枚举里时给 BAD_REQUEST，不写盘', async () => {
  await withApp(async ({ patch, json }) => {
    const badSource = await patch({ source: 'ftp' })
    assert.equal(badSource.body.ok, false)
    assert.equal(badSource.body.error.code, 'BAD_REQUEST')
    const badProtocol = await patch({ protocol: 'sora' })
    assert.equal(badProtocol.body.error.code, 'BAD_REQUEST')
    const read = await json('/des-design/api/media')
    assert.equal(read.body.data.source, 'http')
  })
})
