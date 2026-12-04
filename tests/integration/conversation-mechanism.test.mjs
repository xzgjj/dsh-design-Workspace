/**
 * 对话机制端到端（E2E）：HTTP + 真实 vendor 路由 + 假 Harness 接口模型。
 *
 * 复现并锁住图 1 的两个真实故障：
 * 1. `ask_user_question` 的 `execute` 返回 JSON 字符串，而 `output.schema`
 *    声明 object，Harness 判 `"value" must be an object`，提问卡永远弹不出来；
 * 2. 推理模型把 4096 输出预算全花在 reasoning 上，`turn/end` 为 `max-tokens`
 *    且没有可见文本，旧实现把它报成 "turn ended without assistant text"。
 *
 * 这里不启动真实模型：假 Harness 按脚本产生 session 事件，但工具定义、schema
 * 校验、HTTP 路由、落库与产物文件都是真的。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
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

const ASK = {
  tool: 'ask_user_question',
  args: {
    questions: [
      {
        id: 'q1',
        header: '版式',
        question: '这页要哪种版式？',
        options: [
          { label: '编辑风', description: '左文右图，留白克制' },
          { label: '极简', description: '单栏大标题' },
        ],
      },
    ],
  },
}

function hostOf(harness) {
  return {
    get(name) {
      if (name === 'agents') return harness.factory
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'fake', model: 'fake-1' }) }
      return undefined
    },
  }
}

function parseSse(text) {
  return text
    .split('\n\n')
    .filter(block => block.includes('\ndata: '))
    .map(block => {
      const lines = block.split('\n')
      const event = lines.find(line => line.startsWith('event: '))?.slice(7) ?? ''
      const data = lines.filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n')
      return { ...JSON.parse(data), type: event }
    })
}

async function withApp(turns, run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-p34-'))
  const harness = createFakeHarness(turns)
  const app = createDataApp(dataDir, async () => STATUS, hostOf(harness), undefined, undefined, undefined, { maxTokens: 8192 })
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  const json = async (path, init) => {
    const response = await call(path, init)
    return { status: response.status, body: await response.json() }
  }
  try {
    const project = await json('/des-design/api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'page', title: '机制验证' }),
    })
    assert.equal(project.status, 201)
    const projectId = project.body.data.meta.id
    const workspace = project.body.data.workspace ?? join(dataDir, 'projects', projectId)
    const history = await json('/des-design/api/rea/chat/history', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspace }),
    })
    const conversationId = history.body.data.conversationId
    assert.match(conversationId, /^c-/)
    await run({ dataDir, call, json, harness, project, projectId, conversationId })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

function stream(call, conversationId, message, withModel = true) {
  return call('/des-design/api/rea/chat/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      conversationId,
      message,
      ...(withModel ? { model: { provider: 'fake', model: 'fake-1' } } : {}),
    }),
  })
}

async function waitForQuestion(call, conversationId) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const pending = await (await call(`/des-design/api/rea/questions?conversation=${conversationId}`)).json()
    if (pending.ok && pending.data.pending.length > 0) return pending.data.pending[0]
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  throw new Error('question card never appeared')
}

test('多轮 + 提问卡 + 网页交付：工具返回值是对象，产物可回读', async () => {
  await withApp([
    {
      reasoning: '先问版式，再生成。',
      steps: [
        ASK,
        {
          tool: 'web_page_generate',
          args: { title: '机制验证', goal: '验证多轮与交付', sections: ['目标', '结论'], styleId: 'editorial' },
        },
      ],
      text: '已按「编辑风」生成，页面在 page.html。',
    },
    { text: '收到，需要我再改一版吗？' },
  ], async ({ dataDir, call, json, harness, projectId, conversationId }) => {
    const response = await stream(call, conversationId, '做一页示例，只有一页 html')
    const reading = response.text()
    const pending = await waitForQuestion(call, conversationId)
    assert.equal(pending.questions[0].id, 'q1')
    const answered = await json('/des-design/api/rea/questions/respond', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        conversationId,
        rpcId: pending.rpcId,
        answer: { answers: [{ id: 'q1', selected: ['编辑风'] }] },
      }),
    })
    assert.equal(answered.body.data.accepted, true)

    const events = parseSse(await reading)
    assert.equal(events.some(event => event.type === 'error'), false)
    const done = events.at(-1)
    assert.equal(done.type, 'done')
    assert.equal(done.reply, '已按「编辑风」生成，页面在 page.html。')

    // 提问工具的核心回归：返回值必须是对象，且 schema 校验通过。
    assert.deepEqual(harness.toolErrors, [])
    assert.equal(harness.createOptions[0].agentOptions.maxTokens, 8192)
    assert.deepEqual(harness.toolResults.map(result => result.name), ['ask_user_question', 'web_page_generate'])
    const askValue = harness.toolResults[0].value
    assert.equal(typeof askValue, 'object')
    assert.deepEqual(askValue.answers, [{ id: 'q1', selected: ['编辑风'] }])

    // 交付验证：文件真的落盘，而且通过页面路由能取回。
    const artifact = await readFile(join(dataDir, 'projects', projectId, 'exports', 'page.html'), 'utf8')
    assert.match(artifact, /<!doctype html|<html[\s>]/iu)
    const page = await call(`/des-design/api/projects/${projectId}/page/page.html`)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /<!doctype html|<html[\s>]/iu)

    const second = parseSse(await (await stream(call, conversationId, '继续')).text())
    assert.equal(second.some(event => event.type === 'error'), false)
    assert.equal(second.at(-1).reply, '收到，需要我再改一版吗？')

    const view = await (await call(`/des-design/api/rea/chat/history?conversation=${conversationId}`)).json()
    assert.equal(view.data.turns.length, 4)
    assert.deepEqual(view.data.turns.map(turn => turn.role), ['user', 'assistant', 'user', 'assistant'])
    assert.equal(view.data.turns[1].trace.some(step => step.name === 'ask_user_question'), true)
    assert.equal(view.data.turns[1].state === 'error', false)
  })
})

test('max-tokens 空回复：自动重试一次并恢复', async () => {
  await withApp([
    { reasoning: '想很久但没有输出', reason: 'max-tokens' },
    { text: '已恢复：这是你要的一页。' },
  ], async ({ call, harness, conversationId }) => {
    const events = parseSse(await (await stream(call, conversationId, '做一页', false)).text())
    assert.equal(events.some(event => event.type === 'error'), false)
    assert.equal(events.at(-1).reply, '已恢复：这是你要的一页。')
    assert.equal(harness.messages.length, 2, '应当只自动重试一次')
    assert.equal(harness.messages[0].source.kind, 'user')
    assert.equal(harness.messages[1].source.kind, 'plugin', '重试提示不能伪装成用户发言')
    // 没有显式 model 时也必须带上预算，否则又会退回 Harness 的 4096。
    assert.equal(harness.createOptions[0].agentOptions.maxTokens, 8192)
  })
})

test('连续两次截断：OUTPUT_TRUNCATED、失败落盘、下一轮仍可继续', async () => {
  await withApp([
    { reasoning: '第一次耗尽', reason: 'max-tokens' },
    { reasoning: '重试又耗尽', reason: 'max-tokens' },
    { text: '这次正常了。' },
  ], async ({ call, conversationId }) => {
    const events = parseSse(await (await stream(call, conversationId, '再试一次')).text())
    const failure = events.find(event => event.type === 'error')
    assert.equal(failure.code, 'OUTPUT_TRUNCATED')
    assert.match(failure.message, /8192 token/u)

    const failedView = await (await call(`/des-design/api/rea/chat/history?conversation=${conversationId}`)).json()
    assert.equal(failedView.data.turns.length, 2)
    assert.equal(failedView.data.turns[1].role, 'assistant')
    assert.equal(failedView.data.turns[1].state, 'error')
    assert.equal(failedView.data.turns[1].reason, 'max-tokens')

    const next = parseSse(await (await stream(call, conversationId, '继续')).text())
    assert.equal(next.some(event => event.type === 'error'), false)
    assert.equal(next.at(-1).reply, '这次正常了。')
    const view = await (await call(`/des-design/api/rea/chat/history?conversation=${conversationId}`)).json()
    assert.equal(view.data.turns.length, 4)
  })
})
