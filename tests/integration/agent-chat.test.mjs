/**
 * Agent 回合集成：工具面恰好四类、无 mcp__、计划卡、取消不落库。
 *
 * 用假 `agents` / `agentPresets`（不 import dsh-rea，也不启动宿主进程），
 * 事件形状按宿主 `session/event` 的真实字段构造。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp, createAgentRuntime, PRESET_TOOLS, assertToolSurface } from '../../lib/host/index.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: true }, model: { current: { provider: 'deepseek', model: 'v4' } },
  skills: { ppt: true, page: true, card: true, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status', 'agent'],
}

/** 假 preset registry：没有声明 → 登记 → mount 时把四类工具挂到 scope。 */
function fakePresets(seen) {
  return {
    async resolve() {
      throw new Error('not declared')
    },
    async register(definition) {
      seen.preset = definition
      return async () => {}
    },
    async mount(agentCtx) {
      const toolRows = seen.preset.plugins.filter(row => row.id.startsWith('tool-') || row.id === 'plan-mode')
      agentCtx.tools = {
        schemas: () => toolRows.map(row => ({ name: row.name.split('/').pop() })),
      }
    },
  }
}

function fakeAgents(script) {
  const listeners = { event: [], error: [] }
  let cancelCalls = 0
  return {
    calls: () => ({ cancelCalls }),
    async resume() {
      throw new Error('no persisted session')
    },
    async create({ setup }) {
      const ctx = {
        on(event, fn) {
          const bucket = event === 'session/event' ? listeners.event : listeners.error
          bucket.push(fn)
          return () => {}
        },
        systemPrompt: { section: () => () => {} },
        tools: { schemas: () => [] },
      }
      await setup?.(ctx)
      const emit = event => {
        for (const fn of listeners.event) fn({}, event)
      }
      const agent = {
        status: 'running',
        followup() {
          if (script.mode === 'silent') return
          setTimeout(() => {
            for (const event of script.events) emit(event)
          }, 0)
        },
        inject() {},
        cancel() {
          cancelCalls += 1
        },
      }
      return { agent, dispose: async () => {} }
    },
  }
}

function textEvent(text) {
  return { type: 'assistant/chunk', data: { chunk: { type: 'text-delta', text } } }
}

function messageEvent(text, usage) {
  return { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] }, usage } }
}

const PLAN = '<plan>{"kind":"page","title":"新品落地页","outline":["首屏","卖点","对比","行动"]}</plan>'
const REPLY = `${PLAN}\n先做一页，再补对比表。`

const SCRIPT = {
  mode: 'normal',
  events: [
    { type: 'turn/start', data: { turn: 0 } },
    textEvent('先做一页，'),
    textEvent('再补对比表。'),
    messageEvent(REPLY, { inputTokens: 120, outputTokens: 40, cacheReadTokens: 20 }),
    { type: 'tool/call', data: { name: 'str_replace_editor', arguments: '{"path":"page.html"}' } },
    { type: 'tool/result', data: { message: { content: [{ isError: false, content: [{ text: 'written' }] }] } } },
    { type: 'turn/end', data: { reason: { kind: 'completed' } } },
  ],
}

function fakeHost(script) {
  const seen = {}
  return { seen, host: { get: name => (name === 'agents' ? fakeAgents(script) : name === 'agentPresets' ? fakePresets(seen) : undefined) } }
}

async function withApp(run, script = SCRIPT) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-agent-'))
  const made = fakeHost(script)
  const app = createDataApp(dataDir, async () => STATUS, made.host)
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  try {
    await run({ dataDir, call, made })
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

function parseSse(text) {
  return text
    .split('\n\n')
    .filter(block => block.startsWith('data: '))
    .map(block => JSON.parse(block.slice(6)))
}

test('Agent 回合：plan 卡从正文剥离，delta 与 done 齐全', async () => {
  await withApp(async ({ call, made }) => {
    const response = await call('/des-design/api/chat/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '帮我做一个新品落地页' }),
    })
    const events = parseSse(await response.text())
    const types = events.map(event => event.type)
    assert.ok(types.includes('plan'), '应当出现 plan 事件')
    assert.equal(types.at(-1), 'done')
    const plan = events.find(event => event.type === 'plan').plan
    assert.equal(plan.kind, 'page')
    assert.equal(plan.title, '新品落地页')
    assert.deepEqual(plan.outline, ['首屏', '卖点', '对比', '行动'])
    const done = events.at(-1)
    assert.equal(done.turn.reply, '先做一页，再补对比表。', '正文不应残留 <plan> 标签')
    assert.ok(done.turn.activity.some(item => item.kind === 'tool'), '工具调用要进活动行')
    assert.equal(done.turn.canceled, false)
    // 工具面：登记行恰好 persona + 四类工具
    assert.equal(made.seen.preset.plugins.length, PRESET_TOOLS.length + 1)
  })
}, { concurrency: false })

test('工具面恰好四类且不含 mcp__ / rea', async () => {
  await withApp(async ({ call }) => {
    const info = await (await call('/des-design/api/agent/info')).json()
    assert.equal(info.data.available, true)
    assert.equal(info.data.preset, 'des-design')
    assert.equal(info.data.tools.length, 4)
    assert.deepEqual(info.data.tools.map(row => row.family).sort(), ['file', 'goal', 'plan', 'skill'])
    assert.ok(info.data.tools.every(row => !row.name.startsWith('mcp__') && !row.name.includes('rea__')))
    assert.doesNotThrow(() => assertToolSurface(info.data.tools.map(row => row.name.split('/').pop())))
  })
})

test('取消：抛 CANCELED、不产生 done、不落半截轮次', async () => {
  const seen = {}
  const runtime = createAgentRuntime({
    agents: fakeAgents({ mode: 'silent', events: [] }),
    presets: fakePresets(seen),
    cwd: tmpdir(),
  })
  const events = []
  const pending = runtime.run({ threadId: 'thr-cancel', message: '慢慢写，先别结束' }, event => events.push(event))
  await new Promise(done => setTimeout(done, 150))
  assert.equal(runtime.cancel('thr-cancel'), true)
  await assert.rejects(pending, error => error.code === 'CANCELED')
  assert.equal(events.some(event => event.type === 'done'), false)
  assert.equal(events.some(event => event.type === 'delta'), false)
})

test('取消未知线程 / 无进行中回合：返回 false，不误伤别的会话', async () => {
  const seen = {}
  const runtime = createAgentRuntime({ agents: fakeAgents({ mode: 'normal', events: [] }), presets: fakePresets(seen) })
  assert.equal(runtime.cancel('thr-none'), false)
})
