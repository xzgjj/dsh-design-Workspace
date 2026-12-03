/**
 * HTTP 集成：vendor dsh-rea 的对话控制面挂在 `/des-design/api/rea/*` 下。
 *
 * 覆盖点：
 * 1. status 在无模型 / 无 agent 时也返回 200，并如实报"不可聊"，不谎报能力；
 * 2. drives 返回本机盘符与桌面项，结构符合 DriveListView；
 * 3. tree 对不存在目录走统一错误出口（TARGET_NOT_FOUND），不是 500 裸抛；
 * 4. 未知 rea 子路由返回 404 NOT_FOUND，不落到设计域路由；
 * 5. chat 在缺模型时给出 NO_MODEL 业务错误码，而不是挂起或空 200。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'
import { TraceRecorder } from '../../lib/trace-recorder.js'
import { TraceStore } from '../../lib/trace-store.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false }, model: { current: null },
  skills: { ppt: false, page: false, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status'],
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-rea-'))
  // 对话失败也会落一条追踪事件；用完先 flush 再删目录，避免异步写与清理竞争。
  const recorder = new TraceRecorder(new TraceStore(join(dataDir, 'trace')))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined }, undefined, undefined, recorder)
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    return { status: response.status, body: await response.json() }
  }
  try {
    await run({ dataDir, json, app })
  } finally {
    await recorder.flush()
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('rea status 在无模型无 agent 时可读且如实降级', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/status')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    const snapshot = body.data
    assert.equal(typeof snapshot.contractVersion, 'number')
    assert.equal(snapshot.runtime.nodeCompatible, true)
    // 设计插件不装 REA 逆向引擎：这两项必须如实为 false，工作台据此显示"未安装"。
    assert.equal(snapshot.runtime.reaInstalled, false)
    assert.equal(snapshot.runtime.reaSupported, false)
  })
})

test('rea drives 返回本机盘符与桌面项', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/drives')
    assert.equal(status, 200)
    const view = body.data
    assert.ok(Array.isArray(view.drives))
    if (process.platform === 'win32') {
      assert.ok(view.drives.length > 0)
      assert.equal(view.drives[0].kind, 'drive')
      assert.match(view.drives[0].path, /^[A-Za-z]:\\$/)
    }
    assert.ok(view.desktop === null || view.desktop.kind === 'desktop')
  })
})

test('rea tree 对不存在目录走统一错误出口', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/tree?dir=Z%3A%5C__no_such__')
    assert.equal(status, 404)
    assert.equal(body.ok, false)
    assert.equal(body.error.code, 'TARGET_NOT_FOUND')
  })
})

test('rea 未知子路由返回 404 NOT_FOUND', async () => {
  await withApp(async ({ json }) => {
    const { status, body } = await json('/des-design/api/rea/nope')
    assert.equal(status, 404)
    assert.equal(body.error.code, 'NOT_FOUND')
  })
})

test('rea chat 缺 message 报 INVALID_REQUEST，缺模型报 NO_MODEL', async () => {
  await withApp(async ({ json }) => {
    const empty = await json('/des-design/api/rea/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
    assert.equal(empty.status, 400)
    assert.equal(empty.body.error.code, 'INVALID_REQUEST')

    const noModel = await json('/des-design/api/rea/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '你好' }),
    })
    assert.equal(noModel.status, 503)
    assert.equal(noModel.body.error.code, 'NO_MODEL')
  })
})
