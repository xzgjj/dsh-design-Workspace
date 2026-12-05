/**
 * 裸模型对话的输出预算（P36 回归）。
 *
 * 历史故障：`model-chat.ts` 把单步预算写死成 2400，宿主没有 agent 时
 * 长回答会被截断，且与 Harness 的"省略即用模型默认上限"约定相反。
 * 这里从 `prepareCall` 的入参直接断言：没配就不传，配了就照传。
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
  agent: { available: false }, model: { current: { provider: 'fake', model: 'fake-1' } },
  skills: { ppt: false, page: true, card: true, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status', 'chat'],
}

function recordingLlm() {
  const calls = []
  return {
    calls,
    async prepareCall(config) {
      calls.push(config)
      return {
        config,
        async *stream() {
          yield { type: 'text-delta', text: '好' }
          yield { type: 'finish', reason: { kind: 'completed' } }
        },
      }
    },
  }
}

async function turn(options, init) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-p36-budget-'))
  const llm = recordingLlm()
  const host = {
    get(name) {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'fake-1' }) }
      return undefined
    },
  }
  const app = createDataApp(dataDir, async () => STATUS, host, undefined, undefined, undefined, options)
  try {
    const response = await app.fetch(new Request('http://127.0.0.1/des-design/api/chat/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(init),
    }))
    await response.text()
    return { status: response.status, calls: llm.calls }
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('没有配置预算时不传 maxTokens：由模型适配器用自己的默认上限', async () => {
  const result = await turn({}, { message: '写一段长文案' })
  assert.equal(result.status, 200)
  // 正文第一枪；计划那一枪有自己的小额度（结构化 JSON，见 model-chat 的 PLAN_MAX_TOKENS）。
  assert.equal('maxTokens' in result.calls[0], false, '没配就不能替模型压一个小额度')
})

test('显式配置预算时原样透传（这里 3000）', async () => {
  const result = await turn({ maxTokens: 3000 }, { message: '写一段长文案' })
  assert.equal(result.status, 200)
  assert.equal(result.calls[0]?.maxTokens, 3000)
})
