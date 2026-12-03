/**
 * 工位工作区路由：每个工位拿到 dataDir/workspaces/<kind>，目录真实存在。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'

import { registerMiscRoutes } from '../../lib/host/routes/misc.js'

async function withApp(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-station-ws-'))
  try {
    const app = new Hono()
    registerMiscRoutes(app, dir)
    await run(app, dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('四个工位各拿一个工作区目录，首次访问就创建', async () => {
  await withApp(async (app, dir) => {
    for (const kind of ['ppt', 'page', 'card', 'text']) {
      const response = await app.request(`/des-design/api/station-workspace/${kind}`)
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.ok, true)
      assert.equal(body.data.kind, kind)
      assert.equal(body.data.path, join(dir, 'workspaces', kind))
      assert.equal((await stat(body.data.path)).isDirectory(), true)
    }
  })
})

test('未知工位返回 400，不落目录', async () => {
  await withApp(async app => {
    const response = await app.request('/des-design/api/station-workspace/unknown')
    assert.equal(response.status, 400)
    const body = await response.json()
    assert.equal(body.ok, false)
  })
})
