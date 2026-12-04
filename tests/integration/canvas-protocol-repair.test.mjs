/**
 * 画布协议面单测（P30 修复批次）。
 *
 * 这一批修的是"点了没反应"的两个真实源头，都在协议层可见，所以按协议钉：
 *  1. `suggest` 必须给"没被占用、能直接回车"的名字（`untitled` / `untitled-2`），
 *     因为 vendor 的新建面板把它的回执直接预填输入框；
 *  2. 三个任务轮询动作必须回空列表而不是 422 —— 能力裁掉了，任务确实是空的，
 *     每 1.5 秒三条 422 只会把控制台刷成噪声；
 *  3. 裁剪之外的未知动作仍然显式 422，不许因为上面那条变成"什么都收下"。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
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

const BASE = '/des-design/api/canvas/drawai'
const HEADERS = { 'content-type': 'application/json', 'x-drawai-save': '1' }

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-p30proto-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const post = async body => {
    const response = await app.fetch(new Request(`http://127.0.0.1${BASE}/save`, {
      method: 'POST', headers: HEADERS, body: JSON.stringify(body),
    }))
    return { status: response.status, body: await response.json() }
  }
  try {
    await run({ dataDir, post })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('suggest：第一次给 untitled，占用了就往上加序号，绝不返回同一名字', async () => {
  await withApp(async ({ post }) => {
    const first = await post({ action: 'suggest', base: 'untitled' })
    assert.equal(first.status, 200)
    assert.equal(first.body.ok, true)
    assert.equal(first.body.name, 'untitled')
    // 探名不落盘：探两次必须还是同一个答案。
    assert.equal((await post({ action: 'suggest', base: 'untitled' })).body.name, 'untitled')

    await post({ action: 'create', name: 'untitled' })
    const second = await post({ action: 'suggest', base: 'untitled' })
    assert.equal(second.body.name, 'untitled-2')

    await post({ action: 'create', name: 'untitled-2' })
    assert.equal((await post({ action: 'suggest', base: 'untitled' })).body.name, 'untitled-3')
  })
})

test('任务轮询回空列表：drawing / video-export / motion 三个 list 都不再 422', async () => {
  await withApp(async ({ post }) => {
    for (const action of ['drawing-task-list', 'media-video-export-list', 'motion-task-list']) {
      const reply = await post({ action })
      assert.equal(reply.status, 200, action)
      assert.equal(reply.body.ok, true, action)
      assert.deepEqual(reply.body.jobs, [], action)
    }
  })
})

test('裁剪之外的未知动作仍然显式 422，错误码是 OP_UNSUPPORTED', async () => {
  await withApp(async ({ post }) => {
    const reply = await post({ action: 'video-trace-start' })
    assert.equal(reply.status, 422)
    assert.equal(reply.body.ok, false)
    assert.equal(reply.body.code, 'OP_UNSUPPORTED')
    assert.match(String(reply.body.error), /video-trace-start/)
  })
})
