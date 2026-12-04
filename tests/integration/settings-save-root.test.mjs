/**
 * 设置首页「项目默认保存位置」落盘测试（P21）。
 *
 * 锁：PATCH 只接受已存在且可写的绝对目录；新建工程真的落到所选根，
 * 默认数据目录留指针，读回与删除都走同一份解析。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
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
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-root-'))
  const saveRoot = await mkdtemp(join(tmpdir(), 'dsd-out-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  const send = (method, path, body) => json(path, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  try {
    await run({ dataDir, saveRoot, json, send })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
    await rm(saveRoot, { recursive: true, force: true })
  }
}

test('项目保存位置只接受已存在的目录；不存在给 400 且不落配置', async () => {
  await withApp(async ({ json, send }) => {
    const bad = await send('PATCH', '/des-design/api/settings', { saveRoot: join(tmpdir(), 'dsd-not-exist-xyz') })
    assert.equal(bad.status, 400)
    const read = await json('/des-design/api/settings')
    assert.equal(read.body.data.saveRoot, '')
  })
})

test('新建工程落到项目保存位置，默认目录留指针且能读回', async () => {
  await withApp(async ({ dataDir, saveRoot, json, send }) => {
    const saved = await send('PATCH', '/des-design/api/settings', { saveRoot })
    assert.equal(saved.status, 200)
    assert.equal(saved.body.data.saveRoot, saveRoot)

    const created = await send('POST', '/des-design/api/projects', { kind: 'page', title: '保存位置测试' })
    assert.equal(created.status, 201)
    const id = created.body.data.meta.id

    await access(join(saveRoot, 'projects', id, 'project.json'))
    const marker = await readFile(join(dataDir, 'projects', id, '.root'), 'utf8')
    assert.equal(marker, saveRoot)

    const read = await json(`/des-design/api/projects/${id}`)
    assert.equal(read.status, 200)
    assert.equal(read.body.data.meta.title, '保存位置测试')

    const removed = await send('DELETE', `/des-design/api/projects/${id}`)
    assert.equal(removed.status, 200, JSON.stringify(removed.body))
    await assert.rejects(access(join(dataDir, 'projects', id)), /ENOENT/)
  })
})
