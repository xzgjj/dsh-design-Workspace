/**
 * 四个「有码无断言」错误码的回归（P32-S4）。
 *
 * EXPORT_FAILED / AGENT_UNAVAILABLE / PROVIDER_ERROR / BRIDGE_TIMEOUT
 * 此前在 src 里会抛，但测试从没断言过；这里各自打一条最小的触发路径。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Limiter, PptService, assertToolSurface, ensurePreset, invokeCore, runDesignChat } from '../../lib/host/index.js'

function pptRepo(project) {
  return {
    create: async () => project,
    read: async () => project,
    directory: () => join(tmpdir(), 'dsd-export'),
    replacePayload: async () => ({ revision: project.meta.revision }),
    applyOps: async () => ({ revision: project.meta.revision }),
  }
}

const PPT = { meta: { id: 'des-abcdef', kind: 'ppt', revision: 2, title: '导出' }, deck: { title: '导出', slides: [] } }

test('引擎产出不完整 → EXPORT_FAILED（静态文案）', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-export-'))
  try {
    const service = new PptService(dir, { build: async () => ({ ok: false }) }, undefined, async () => '', pptRepo(PPT))
    await assert.rejects(service.exportDeck('des-abcdef'), error => error.code === 'EXPORT_FAILED')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('引擎抛异常 → EXPORT_FAILED，且不把内部路径漏进文案', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-export-'))
  try {
    const engine = { build: async () => { throw new Error(`EACCES: ${dir}/secret`) } }
    const service = new PptService(dir, engine, undefined, async () => '', pptRepo(PPT))
    await assert.rejects(service.exportDeck('des-abcdef'), error => {
      assert.equal(error.code, 'EXPORT_FAILED')
      assert.equal(error.message, '演示文稿导出失败，请重试')
      assert.equal(error.message.includes(dir), false)
      return true
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('工具面数量或权限被污染 → AGENT_UNAVAILABLE', async () => {
  assert.throws(() => assertToolSurface(['des_design_echo']), error => error.code === 'AGENT_UNAVAILABLE')
  await assert.rejects(ensurePreset(undefined), error => error.code === 'AGENT_UNAVAILABLE')
})

test('模型流返回失败帧 → PROVIDER_ERROR', async () => {
  const deps = {
    llm: {
      prepareCall: async () => ({
        config: {},
        stream: async function* () {
          yield { type: 'finish', reason: { kind: 'error', failure: { message: '上游 500' } } }
        },
      }),
    },
    selection: () => ({ provider: 'p', model: 'm' }),
  }
  await assert.rejects(
    runDesignChat(deps, { message: '你好' }, { signal: new AbortController().signal }),
    error => error.code === 'PROVIDER_ERROR' && error.message === '上游 500',
  )
})

test('执行器超时 → BRIDGE_TIMEOUT', async () => {
  const ports = {
    now: () => Date.now(),
    version: 'test',
    settings: async () => ({ bridge: { enabled: true, allow: { des_design_info: true }, allowWrite: false, timeoutMs: 20, maxResultBytes: 1024 } }),
    executors: new Map([['des_design_info', () => new Promise(() => {})]]),
    readLimiter: new Limiter(1),
    writeLimiter: new Limiter(1),
    log: async () => undefined,
    note: async () => undefined,
  }
  const outcome = await invokeCore(ports, { tool: 'des_design_info', args: {} })
  assert.equal(outcome.ok, false)
  assert.equal(outcome.error.code, 'BRIDGE_TIMEOUT')
})
