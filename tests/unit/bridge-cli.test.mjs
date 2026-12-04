/**
 * 桥命令行单测（P22）：退出码是脚本契约，必须逐一锁死。
 *
 * 0 成功 / 2 用法 / 3 已关闭 / 4 策略拒绝 / 5 执行失败。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'

import { runBridge } from '../../lib/bridge-cli.js'

function sink() {
  const stream = new PassThrough()
  const chunks = []
  stream.on('data', chunk => chunks.push(String(chunk)))
  return { stream, text: () => chunks.join('') }
}

async function withDir(enabled, run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-bridge-cli-'))
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'settings.json'), JSON.stringify({ bridge: { enabled } }), 'utf8')
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('关闭态 call 退出 3，回执里带 BRIDGE_DISABLED 与下一步', async () => {
  await withDir(false, async dir => {
    const out = sink()
    const err = sink()
    const code = await runBridge(['call', 'des_design_info', '--json'], dir, { stdout: out.stream, stderr: err.stream })
    assert.equal(code, 3)
    const payload = JSON.parse(out.text())
    assert.equal(payload.ok, false)
    assert.equal(payload.error.code, 'BRIDGE_DISABLED')
    assert.equal(typeof payload.error.hint, 'string')
  })
})

test('开启态只读 call 退出 0，输出与模型看到的是同一份信封', async () => {
  await withDir(true, async dir => {
    const out = sink()
    const code = await runBridge(['call', 'des_design_echo', '--args', '{"message":"hi"}', '--json'], dir, { stdout: out.stream, stderr: sink().stream })
    assert.equal(code, 0)
    const payload = JSON.parse(out.text())
    assert.equal(payload.ok, true)
    assert.equal(payload.data.echo, 'hi')
    assert.equal(payload.meta.sessionId, 'cli')
  })
})

test('写类未开闸退出 4；未知能力与坏参数退出 2', async () => {
  await withDir(true, async dir => {
    const out = sink()
    const denied = await runBridge(['call', 'des_design_project_create', '--args', '{"title":"x","kind":"page","confirm":true}', '--json'], dir, { stdout: out.stream, stderr: sink().stream })
    assert.equal(denied, 4)
    assert.equal(JSON.parse(out.text()).error.code, 'BRIDGE_DENIED')

    const missing = await runBridge(['call', 'des_design_nope'], dir, { stdout: sink().stream, stderr: sink().stream })
    assert.equal(missing, 2)

    const bad = await runBridge(['call', 'des_design_echo', '--args', '{oops'], dir, { stdout: sink().stream, stderr: sink().stream })
    assert.equal(bad, 2)
  })
})

test('list 给出 7 条能力与生效标记；describe 未知 id 退出 2', async () => {
  await withDir(true, async dir => {
    const out = sink()
    const code = await runBridge(['list', '--json'], dir, { stdout: out.stream, stderr: sink().stream })
    assert.equal(code, 0)
    const payload = JSON.parse(out.text())
    assert.equal(payload.tools.length, 7)
    assert.equal(payload.tools.filter(tool => tool.effective).length, 5)
    assert.equal(payload.enabled, true)

    const miss = await runBridge(['describe', 'des_design_nope'], dir, { stdout: sink().stream, stderr: sink().stream })
    assert.equal(miss, 2)
  })
})

test('未知命令退出 2 并打印用法', async () => {
  const out = sink()
  const err = sink()
  const code = await runBridge(['nonsense'], 'ignored', { stdout: out.stream, stderr: err.stream })
  assert.equal(code, 2)
  assert.match(err.text(), /用法：bridge/)
})

test('入口参数归一：只给选项也进 serve', async () => {
  const { serveArgv } = await import('../../lib/bridge-cli.js')
  assert.deepEqual(serveArgv([]), ['serve'])
  assert.deepEqual(serveArgv(['--data-dir', 'C:/x']), ['serve', '--data-dir', 'C:/x'])
  assert.deepEqual(serveArgv(['list', '--json']), ['list', '--json'])
})

test('接入片段的 command 不能是 Electron 自身', async () => {
  const { buildSnippet } = await import('../../lib/bridge-snippet.js')
  const view = buildSnippet({ node: 'D:/deepseek_herness/DeepSeek Harness.exe', entry: 'D:/x/lib/bridge.js', dataDir: 'C:/d' })
  assert.equal(JSON.parse(view.json).mcpServers['des-design'].command, 'node')
  assert.equal(view.node, 'node')
  const real = buildSnippet({ node: 'C:/Program Files/nodejs/node.exe', entry: 'D:/x/lib/bridge.js', dataDir: 'C:/d' })
  assert.equal(real.node, 'C:/Program Files/nodejs/node.exe')
})
