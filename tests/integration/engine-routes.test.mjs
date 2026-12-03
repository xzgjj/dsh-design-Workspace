/**
 * 引擎与工位路由集成：样式目录、skill 清单、网页生成降级链。
 *
 * 假 engine 不启动 dsh-ppt，也不要求 Playwright：
 * 缺依赖时接口必须给 `degraded`，不能伪造导出。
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
  skills: { ppt: false, page: true, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status'],
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-engine-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  try {
    await run({ call })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

const post = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

test('skill 清单：知识层 + 渲染层五条，都带中文说明', async () => {
  await withApp(async ({ call }) => {
    const response = await call('/des-design/api/engine/skills')
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.ok, true)
    assert.equal(body.data.web.length, 5)
    for (const skill of body.data.web) {
      assert.equal(typeof skill.label, 'string')
      assert.ok(skill.label.length > 0, 'skill 必须有中文名')
      assert.ok(skill.purpose.length > 0, 'skill 必须有中文用途')
      assert.ok(skill.layer === 'knowledge' || skill.layer === 'render')
    }
  })
})

test('PPT 引擎缺席：样式目录 available:false 且给原因，不返回空列表冒充', async () => {
  await withApp(async ({ call }) => {
    const catalog = await (await call('/des-design/api/engine/catalog')).json()
    assert.equal(catalog.ok, true)
    assert.equal(catalog.data.ppt.available, false)
    assert.equal(typeof catalog.data.ppt.reason, 'string')

    const styles = await (await call('/des-design/api/engine/styles')).json()
    assert.equal(styles.ok, true)
    assert.equal(styles.data.available, false)
    assert.deepEqual(styles.data.themes, [])
  })
})

test('网页工位：一句话 brief 出 page.html，缺渲染依赖标 degraded', async () => {
  await withApp(async ({ call }) => {
    const created = await (await call('/des-design/api/projects', post({ kind: 'page', title: '新品落地页' }))).json()
    assert.equal(created.ok, true)
    const id = created.data.meta.id

    const generated = await (await call(`/des-design/api/projects/${id}/station/generate`, post({ title: '新品落地页', styleId: 'editorial' }))).json()
    assert.equal(generated.ok, true)
    assert.ok(generated.data.files.includes('page.html'), '至少要落 page.html')
    assert.ok(generated.data.degraded.length > 0, '缺 Playwright/guizang 时必须报 degraded')
    assert.ok(generated.data.degraded.includes('render-skill-missing') || generated.data.degraded.includes('playwright-missing'))

    const preview = await (await call(`/des-design/api/projects/${id}/station/preview`)).json()
    assert.equal(preview.data.available, true)
    assert.match(preview.data.html, /<h1/)
    assert.ok(preview.data.degraded.length > 0)
  })
})

test('未知工程：预览与生成都给 NOT_FOUND，不静默成功', async () => {
  await withApp(async ({ call }) => {
    const created = await (await call('/des-design/api/projects', post({ kind: 'page', title: '临时页' }))).json()
    const ghost = `${created.data.meta.id.slice(0, -2)}zz`
    const generated = await call(`/des-design/api/projects/${ghost}/station/generate`, post({ styleId: 'editorial' }))
    assert.equal(generated.status, 404)
    const body = await generated.json()
    assert.equal(body.error.code, 'PROJECT_NOT_FOUND')
    assert.equal(body.error.message.includes(ghost), false, '不能把内部 id 漏进错误文案')
    const preview = await call(`/des-design/api/projects/${ghost}/station/preview`)
    assert.equal(preview.status, 404)
  })
})
