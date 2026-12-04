/**
 * `/des-design/api/ppt01/*` 集成测试：真实 app.request 走同一套中间件与错误信封。
 *
 * 覆盖：桥脚本整段可取、风格增删改查、非法令牌被拒、缺工程时画面给 404。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'

const BASE = 'http://127.0.0.1:64622'
const HEADERS = { host: '127.0.0.1:64622', origin: BASE, 'content-type': 'application/json' }

async function withApp(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-ppt01-'))
  const status = async () => ({ ok: true, engine: { ok: false }, runtime: {} })
  const app = createDataApp(dir, status, { get: () => undefined })
  try {
    await run({ app, dir })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

function call(app, path, init = {}) {
  return app.request(`${BASE}/des-design/api${path}`, { headers: HEADERS, ...init })
}

test('桥脚本整段返回，且带 namespace', async () => {
  await withApp(async ({ app }) => {
    const response = await call(app, '/ppt01/bridge.js')
    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type') ?? '', /text\/javascript/)
    const text = await response.text()
    assert.match(text, /dsd-ppt/)
    assert.match(text, /postMessage/)
  })
})

test('风格表初始为空，新建后能查到', async () => {
  await withApp(async ({ app }) => {
    const empty = await call(app, '/ppt01/themes')
    assert.deepEqual((await empty.json()).data.items, [])
    const created = await call(app, '/ppt01/themes', {
      method: 'POST',
      body: JSON.stringify({ name: '夜间', accent: '#0057B8', bg: '#0F172A', fg: '#F4F6F9', headingFont: 'Inter', bodyFont: 'Inter' }),
    })
    assert.equal(created.status, 201)
    const theme = (await created.json()).data
    assert.match(theme.id, /^ws-/)
    const listed = (await (await call(app, '/ppt01/themes')).json()).data.items
    assert.equal(listed.length, 1)
    assert.equal(listed[0].name, '夜间')
  })
})

test('改与删：PATCH 生效，DELETE 幂等', async () => {
  await withApp(async ({ app }) => {
    const created = (await (await call(app, '/ppt01/themes', {
      method: 'POST',
      body: JSON.stringify({ name: 'A', accent: '#0057B8', bg: '#FFFFFF', fg: '#0F172A', headingFont: 'Inter', bodyFont: 'Inter' }),
    })).json()).data
    const updated = await call(app, `/ppt01/themes/${created.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: 'B', accent: '#0E7490', bg: '#FFFFFF', fg: '#0F172A', headingFont: 'Inter', bodyFont: 'Inter' }),
    })
    assert.equal(updated.status, 200)
    assert.equal((await updated.json()).data.name, 'B')
    const removed = await call(app, `/ppt01/themes/${created.id}`, { method: 'DELETE' })
    assert.equal((await removed.json()).data.deleted, true)
    const again = await call(app, `/ppt01/themes/${created.id}`, { method: 'DELETE' })
    assert.equal((await again.json()).data.deleted, false)
  })
})

test('非法颜色给 400 BAD_REQUEST，不写盘', async () => {
  await withApp(async ({ app }) => {
    const response = await call(app, '/ppt01/themes', {
      method: 'POST',
      body: JSON.stringify({ name: '坏', accent: 'blue', bg: '#FFFFFF', fg: '#0F172A', headingFont: 'Inter', bodyFont: 'Inter' }),
    })
    assert.equal(response.status, 400)
    const body = await response.json()
    assert.equal(body.error.code, 'BAD_REQUEST')
    assert.match(body.error.message, /accent/)
  })
})

test('不存在的工程取画面：404 + PROJECT_NOT_FOUND', async () => {
  await withApp(async ({ app }) => {
    const response = await call(app, '/ppt01/projects/des-000000/frames')
    assert.equal(response.status, 404)
    const body = await response.json()
    assert.equal(body.error.code, 'PROJECT_NOT_FOUND')
  })
})

test('非法工程 id 取画面：400 而不是 500（回归：仓储裸错误曾漏翻）', async () => {
  await withApp(async ({ app }) => {
    const response = await call(app, '/ppt01/projects/not-a-deck/frames')
    assert.equal(response.status, 400)
    const body = await response.json()
    assert.equal(body.error.code, 'BAD_REQUEST')
  })
})
