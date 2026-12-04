/**
 * MCP stdio 端到端（P22）：真起一个子进程，按 JSON-RPC 走一遍。
 *
 * 这条用例的价值在于"真进程"：握手、工具表、调用、关闭态退出码
 * 都不是 mock 能证明的。关闭态必须退出 3，且不回任何一帧。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENTRY = fileURLToPath(new URL('../../lib/bridge.js', import.meta.url))

function open(dataDir) {
  const child = spawn(process.execPath, [ENTRY, 'serve', '--data-dir', dataDir], { stdio: ['pipe', 'pipe', 'pipe'], env: process.env })
  const state = { frames: [], code: null, stderr: '' }
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    for (const line of String(chunk).split('\n')) {
      if (line.trim() === '') continue
      try {
        state.frames.push(JSON.parse(line))
      } catch {
        // 非 JSON 行按"坏帧"忽略：用例只关心协议帧。
      }
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { state.stderr += String(chunk) })
  child.on('exit', value => { state.code = value })
  return {
    child,
    state,
    send: frame => child.stdin.write(`${JSON.stringify(frame)}\n`),
  }
}

async function waitFor(read, label, timeoutMs = 5000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = read()
    if (value !== undefined && value !== null && value !== false) return value
    await new Promise(resolve => setTimeout(resolve, 40))
  }
  throw new Error(`超时：${label}`)
}

async function makeDir(enabled) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-bridge-stdio-'))
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'settings.json'), JSON.stringify({ bridge: { enabled } }), 'utf8')
  return dir
}

test('关闭态：不发握手，直接退出 3', async () => {
  const dir = await makeDir(false)
  const session = open(dir)
  try {
    const code = await waitFor(() => session.state.code, '关闭态退出')
    assert.equal(code, 3)
    assert.deepEqual(session.state.frames, [])
    assert.match(session.state.stderr, /BRIDGE_DISABLED/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('开启态：initialize → tools/list → tools/call → 断开退出 0', async () => {
  const dir = await makeDir(true)
  const session = open(dir)
  try {
    session.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } } })
    const init = await waitFor(() => session.state.frames.find(frame => frame.id === 1), 'initialize')
    assert.equal(init.result.protocolVersion, '2025-06-18')
    assert.equal(init.result.serverInfo.name, 'des-design-bridge')
    assert.equal(init.result.capabilities.tools.listChanged, true)

    session.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const list = await waitFor(() => session.state.frames.find(frame => frame.id === 2), 'tools/list')
    assert.equal(list.result.tools.length, 5)

    session.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'des_design_info', arguments: {} } })
    const call = await waitFor(() => session.state.frames.find(frame => frame.id === 3), 'tools/call')
    assert.equal(call.result.isError, false)
    const payload = JSON.parse(call.result.content[0].text)
    assert.equal(payload.ok, true)
    assert.equal(payload.data.bridge.enabled, true)
    assert.equal(typeof call.result._meta.durationMs, 'number')

    session.send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mcp__nope', arguments: {} } })
    const unknown = await waitFor(() => session.state.frames.find(frame => frame.id === 4), 'unknown tool')
    assert.equal(unknown.result.isError, true)
    assert.match(unknown.result.content[0].text, /OP_UNSUPPORTED/)

    session.send({ jsonrpc: '2.0', id: 5, method: 'ping' })
    const ping = await waitFor(() => session.state.frames.find(frame => frame.id === 5), 'ping')
    assert.deepEqual(ping.result, {})

    session.child.stdin.end()
    const code = await waitFor(() => session.state.code, '正常退出')
    assert.equal(code, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('运行中关掉开关：工具表清零并推送 list_changed，调用回 BRIDGE_DISABLED', async () => {
  const dir = await makeDir(true)
  const session = open(dir)
  try {
    session.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {} } })
    await waitFor(() => session.state.frames.find(frame => frame.id === 1), 'initialize')

    await writeFile(join(dir, 'settings.json'), JSON.stringify({ bridge: { enabled: false } }), 'utf8')
    const notice = await waitFor(
      () => session.state.frames.find(frame => frame.method === 'notifications/tools/list_changed'),
      'list_changed 推送',
    )
    assert.equal(typeof notice.params.count, 'number')

    session.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    const list = await waitFor(() => session.state.frames.find(frame => frame.id === 2), 'tools/list 清零')
    assert.equal(list.result.tools.length, 0)

    session.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'des_design_info', arguments: {} } })
    const call = await waitFor(() => session.state.frames.find(frame => frame.id === 3), '关闭态调用')
    assert.equal(call.result.isError, true)
    assert.match(call.result.content[0].text, /BRIDGE_DISABLED/)
  } finally {
    session.child.stdin.end()
    await waitFor(() => session.state.code, '退出').catch(() => undefined)
    await rm(dir, { recursive: true, force: true })
  }
})
