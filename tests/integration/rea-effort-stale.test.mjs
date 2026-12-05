/**
 * 思考档不串轮（P36 回归）。
 *
 * 历史故障：批注回合（`mode: 'annotate'`）与裸模型回合同样会"记下"档位，
 * 但只有 agent 回合会取走它；档位留在表里，下一轮真 agent 回合没选思考档
 * 却带着上一轮的档位发请求。这里用真实 HTTP + 假 Harness 复现这条路径。
 *
 * 反向对照：agent 回合自己带的档位必须照常透传，修复不能把功能一起关掉。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'
import { createFakeHarness } from '../helpers/fake-harness.mjs'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: true }, model: { current: { provider: 'fake', model: 'fake-1' } },
  skills: { ppt: false, page: true, card: true, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status', 'chat'],
}

/** 批注路径只需要"能给出一段文本"的模型；不验证措辞。 */
const FAKE_LLM = {
  async prepareCall(config) {
    return {
      config,
      async *stream() {
        yield { type: 'text-delta', text: '- 要点' }
        yield { type: 'finish', reason: { kind: 'completed' } }
      },
    }
  },
}

function hostOf(harness) {
  return {
    get(name) {
      if (name === 'agents') return harness.factory
      if (name === 'llm') return FAKE_LLM
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'fake-1' }) }
      return undefined
    },
  }
}

async function withApp(run, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-p36-effort-'))
  const harness = createFakeHarness([{ text: '收到' }, { text: '收到' }, { text: '收到' }])
  const app = createDataApp(dataDir, async () => STATUS, hostOf(harness), undefined, undefined, undefined, options)
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  const json = async (path, init) => {
    const response = await call(path, init)
    return { status: response.status, body: await response.json() }
  }
  try {
    const project = await json('/des-design/api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'page', title: '思考档回归' }),
    })
    assert.equal(project.status, 201)
    const workspace = project.body.data.workspace ?? join(dataDir, 'projects', project.body.data.meta.id)
    const history = await json('/des-design/api/rea/chat/history', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspace }),
    })
    await run({ call, harness, conversationId: history.body.data.conversationId })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

/** 把 SSE 读完：生成器不消费，回合就不会跑到 select/take。 */
async function drain(call, body) {
  const response = await call('/des-design/api/rea/chat/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  await response.text()
  return response.status
}

test('批注回合留下 high 档位，下一轮 agent 回合不能继承', async () => {
  await withApp(async ({ call, harness, conversationId }) => {
    const annotate = await drain(call, {
      conversationId,
      message: '批注',
      mode: 'annotate',
      resultText: '上一段分析',
      reasoningEffort: 'high',
      model: { provider: 'fake', model: 'fake-1' },
    })
    assert.equal(annotate, 200)

    await drain(call, { conversationId, message: '继续', model: { provider: 'fake', model: 'fake-1' } })
    const last = harness.modelSelections.at(-1)
    assert.equal(last?.provider, 'fake')
    assert.equal('reasoningEffort' in last, false, '批注回合的档位不能串到下一轮')
  })
})

test('agent 回合自己的档位照常透传给 Harness', async () => {
  await withApp(async ({ call, harness, conversationId }) => {
    await drain(call, {
      conversationId,
      message: '继续',
      reasoningEffort: 'medium',
      model: { provider: 'fake', model: 'fake-1' },
    })
    const last = harness.modelSelections.at(-1)
    assert.equal(last?.reasoningEffort, 'medium')
  })
})

test('流式路由回 JSON（参数不合法）时档位立即清掉，不留给下一轮', async () => {
  await withApp(async ({ call, harness, conversationId }) => {
    const rejected = await drain(call, {
      conversationId,
      // 缺 message：vendor 参数校验直接回 JSON，不会产生 SSE 生成器。
      reasoningEffort: 'high',
      model: { provider: 'fake', model: 'fake-1' },
    })
    assert.equal(rejected, 400)

    await drain(call, { conversationId, message: '继续', model: { provider: 'fake', model: 'fake-1' } })
    const last = harness.modelSelections.at(-1)
    assert.equal('reasoningEffort' in last, false, '被拒回合的档位不能留给下一轮')
  })
})
