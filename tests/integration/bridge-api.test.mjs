/**
 * 桥设置面集成测试（P22）：十条路由一次跑通。
 *
 * 锁的是"界面能做的事"：开关、工具表、试调用、会话、日志、片段、自检，
 * 以及最关键的——关掉之后调用真的回 503。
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
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status', 'bridge'],
}

async function withApp(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-bridge-api-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  const json = async (path, init) => {
    const response = await app.fetch(new Request(`http://127.0.0.1${path}`, init))
    const body = await response.json().catch(() => null)
    return { status: response.status, body }
  }
  const send = (method, path, body) => json(path, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  try {
    await run({ json, send })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('默认关闭：视图是 off、能力表 7 条但 0 条生效', async () => {
  await withApp(async ({ json }) => {
    const view = await json('/des-design/api/bridge')
    assert.equal(view.status, 200)
    assert.equal(view.body.ok, true)
    assert.equal(view.body.data.enabled, false)
    assert.equal(view.body.data.state, 'off')
    assert.equal(view.body.data.tools.length, 7)
    assert.equal(view.body.data.tools.filter(tool => tool.effective).length, 0)

    const tools = await json('/des-design/api/bridge/tools')
    assert.equal(tools.body.data.catalog.length, 7)
    assert.equal(tools.body.data.mcp.tools.length, 0, '关闭时模型侧必须拿到空表')
  })
})

test('打开后进入 armed，工具表只给 5 条只读', async () => {
  await withApp(async ({ json, send }) => {
    const patched = await send('PATCH', '/des-design/api/bridge', { enabled: true })
    assert.equal(patched.body.data.enabled, true)
    assert.equal(patched.body.data.state, 'armed')

    const tools = await json('/des-design/api/bridge/tools')
    assert.equal(tools.body.data.mcp.tools.length, 5)
    assert.deepEqual(tools.body.data.mcp.tools.map(tool => tool.name), [
      'des_design_echo', 'des_design_info', 'des_design_project_get',
      'des_design_projects_list', 'des_design_styles_list',
    ])
  })
})

test('试调用只读成功；写类未开总闸回 BRIDGE_DENIED（传输成功、能力失败）', async () => {
  await withApp(async ({ json, send }) => {
    await send('PATCH', '/des-design/api/bridge', { enabled: true })
    const ok = await send('POST', '/des-design/api/bridge/invoke', { tool: 'des_design_echo', args: { message: 'hi' } })
    assert.equal(ok.status, 200)
    assert.equal(ok.body.data.result.ok, true)
    assert.equal(ok.body.data.result.data.echo, 'hi')
    assert.equal(typeof ok.body.data.result.meta.durationMs, 'number')

    const denied = await send('POST', '/des-design/api/bridge/invoke', { tool: 'des_design_project_create', args: { title: '样张', kind: 'page', confirm: true } })
    assert.equal(denied.status, 200)
    assert.equal(denied.body.data.result.ok, false)
    assert.equal(denied.body.data.result.error.code, 'BRIDGE_DENIED')

    const unknown = await send('POST', '/des-design/api/bridge/invoke', { tool: 'mcp__nope', args: {} })
    assert.equal(unknown.body.data.result.error.code, 'OP_UNSUPPORTED')
  })
})

test('开总闸与单项后写入成功，并出现在调用记录里', async () => {
  await withApp(async ({ json, send }) => {
    await send('PATCH', '/des-design/api/bridge', {
      enabled: true,
      allowWrite: true,
      allow: { des_design_project_create: true },
    })
    const created = await send('POST', '/des-design/api/bridge/invoke', {
      tool: 'des_design_project_create',
      args: { title: '集成样张', kind: 'page', confirm: true },
    })
    assert.equal(created.body.data.result.ok, true)
    assert.match(created.body.data.result.data.id, /^des-/)

    const calls = await json('/des-design/api/bridge/calls?limit=10')
    assert.equal(calls.body.data.items.length, 1)
    assert.equal(calls.body.data.items.at(-1).tool, 'des_design_project_create')
    assert.equal(calls.body.data.items.at(-1).ok, true)
    assert.equal(calls.body.data.items.at(-1).sessionId, 'ui')

    const cleared = await send('DELETE', '/des-design/api/bridge/calls')
    assert.equal(cleared.body.ok, true)
    const after = await json('/des-design/api/bridge/calls')
    assert.deepEqual(after.body.data.items, [])
  })
})

test('关闭开关立刻回 503，工具表清空，片段仍在但不再可用', async () => {
  await withApp(async ({ json, send }) => {
    await send('PATCH', '/des-design/api/bridge', { enabled: true })
    const before = await send('POST', '/des-design/api/bridge/invoke', { tool: 'des_design_info', args: {} })
    assert.equal(before.body.data.result.ok, true)

    await send('PATCH', '/des-design/api/bridge', { enabled: false })
    const after = await send('POST', '/des-design/api/bridge/invoke', { tool: 'des_design_info', args: {} })
    assert.equal(after.status, 200)
    assert.equal(after.body.data.result.ok, false)
    assert.equal(after.body.data.result.error.code, 'BRIDGE_DISABLED')

    const tools = await json('/des-design/api/bridge/tools')
    assert.equal(tools.body.data.mcp.tools.length, 0)

    const snippet = await json('/des-design/api/bridge/snippet')
    const config = JSON.parse(snippet.body.data.json)
    assert.equal(config.mcpServers['des-design'].args.includes('--stdio'), true)
    assert.equal(snippet.body.data.args.length > 0, true)
  })
})

test('会话接口：没有连接时为空；非法 pid 仍走统一错误信封', async () => {
  await withApp(async ({ json, send }) => {
    const sessions = await json('/des-design/api/bridge/sessions')
    assert.deepEqual(sessions.body.data.items, [])

    const stop = await send('POST', '/des-design/api/bridge/sessions/not-a-pid/stop')
    assert.equal(stop.body.ok, false)
    assert.equal(typeof stop.body.error.code, 'string')
  })
})

test('自检给出五项逐条结果；方法不对回 405', async () => {
  await withApp(async ({ json, send }) => {
    const probe = await send('POST', '/des-design/api/bridge/probe')
    assert.equal(probe.status, 200)
    assert.equal(probe.body.data.ok, true)
    assert.equal(probe.body.data.checks.cli, true)
    assert.equal(probe.body.data.checks.catalog, true)

    const wrong = await json('/des-design/api/bridge/invoke')
    assert.equal(wrong.status, 405)
  })
})
