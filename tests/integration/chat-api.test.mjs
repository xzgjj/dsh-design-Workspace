/**
 * 对话 HTTP 集成：SSE 帧序、线程落库、刷新恢复、`/skills` 允许清单、文件导入。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false }, model: { current: { provider: 'deepseek', model: 'v4' } },
  skills: { ppt: true, page: true, card: true, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status', 'chat'],
}

function fakeHost(plan = '{"kind":"ppt","title":"季度复盘","outline":["封面","结论","计划"]}') {
  const llm = {
    async prepareCall() {
      return {
        config: {},
        async *stream(input) {
          if (String(input.system).includes('规划器')) {
            yield { type: 'text-delta', text: plan }
            yield { type: 'finish', reason: { kind: 'stop' } }
            return
          }
          yield { type: 'text-delta', text: '先做一版' }
          yield { type: 'text-delta', text: ' 8 页的复盘。' }
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 8 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
  return {
    get(name) {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'deepseek', model: 'v4' }) }
      if (name === 'skills') return {
        snapshot: async () => ({
          complete: true,
          skills: [
            { name: 'dsh-ppt', description: '演示文稿', invocation: { userInvocable: true } },
            { name: 'guizang-page-skill', description: '网页', invocation: { userInvocable: true } },
            { name: 'office-pptx', description: '通用办公', invocation: { userInvocable: true } },
            { name: 'random-tool' },
          ],
        }),
      }
      return undefined
    },
  }
}

async function withApp(run, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-chat-'))
  const app = createDataApp(dataDir, async () => STATUS, options.host ?? fakeHost())
  const call = (path, init) => app.fetch(new Request(`http://127.0.0.1${path}`, init))
  try {
    await run({ dataDir, call })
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

test('POST /chat/stream：先 run、再 delta、再 plan、最后 done 并落库', async () => {
  await withApp(async ({ dataDir, call }) => {
    const response = await call('/des-design/api/chat/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '帮我做一份季度复盘 PPT' }),
    })
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8')
    const events = parseSse(await response.text())
    assert.deepEqual(events.map(event => event.type), ['run', 'run', 'delta', 'delta', 'run', 'plan', 'done'])
    assert.equal(events.filter(event => event.type === 'delta').map(event => event.text).join(''), '先做一版 8 页的复盘。')
    const done = events.at(-1)
    assert.match(done.threadId, /^thr-[0-9a-f]{12}$/)
    assert.equal(done.turn.plan.outline.length, 3)
    assert.equal(done.turn.stats.steps, 3)
    assert.equal(done.turn.stats.tokensOut, 8)

    const history = await (await call(`/des-design/api/chat/history?threadId=${done.threadId}`)).json()
    assert.equal(history.ok, true)
    assert.equal(history.data.messages.length, 2)
    assert.equal(history.data.messages[1].text, '先做一版 8 页的复盘。')
    const raw = await readFile(join(dataDir, 'threads', done.threadId, 'turns.jsonl'), 'utf8')
    assert.match(raw, /先做一版/)
  })
})

test('GET /skills：只返回设计白名单内、且用户可调用的技能', async () => {
  await withApp(async ({ call }) => {
    const body = await (await call('/des-design/api/skills')).json()
    assert.deepEqual(body.data.items.map(item => item.name), ['guizang-page-skill', 'dsh-ppt'])
    assert.equal(body.data.complete, true)
    assert.equal(body.data.items[0].description, '网页')
    assert.equal(body.data.items[0].pinned, undefined)
  })
})

test('GET /skills?station：本工位技能置顶并带 pinned（P21）', async () => {
  await withApp(async ({ call }) => {
    const page = await (await call('/des-design/api/skills?station=page')).json()
    assert.deepEqual(page.data.items.map(item => item.name), ['guizang-page-skill', 'dsh-ppt'])
    assert.equal(page.data.items[0].pinned, true)
    assert.equal(page.data.items[1].pinned, undefined)

    const ppt = await (await call('/des-design/api/skills?station=ppt')).json()
    assert.deepEqual(ppt.data.items.map(item => item.name), ['dsh-ppt', 'guizang-page-skill'])
    assert.equal(ppt.data.items[0].pinned, true)

    // 非法落点等价于缺省，不报错、不影响菜单。
    const bad = await (await call('/des-design/api/skills?station=nope')).json()
    assert.deepEqual(bad.data.items.map(item => item.name), ['guizang-page-skill', 'dsh-ppt'])
    assert.equal(bad.data.items.some(item => item.pinned === true), false)
  })
})

test('POST /files/import：落盘到 imports 并返回绝对路径', async () => {
  await withApp(async ({ dataDir, call }) => {
    const response = await call('/des-design/api/files/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: '需求:说明.txt', base64: Buffer.from('hello').toString('base64') }),
    })
    assert.equal(response.status, 201)
    const body = await response.json()
    assert.equal(body.data.name, '需求-说明.txt')
    assert.ok(body.data.path.startsWith(dataDir))
    assert.equal((await stat(body.data.path)).size, 5)
  })
})

test('没有模型时 SSE 返回 NO_MODEL 错误帧，不写线程', async () => {
  const host = { get: () => undefined }
  await withApp(async ({ dataDir, call }) => {
    const response = await call('/des-design/api/chat/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '你好' }),
    })
    const events = parseSse(await response.text())
    assert.equal(events.length, 1)
    assert.equal(events[0].type, 'error')
    assert.equal(events[0].code, 'NO_MODEL')
    await assert.rejects(() => stat(join(dataDir, 'threads')), /ENOENT/)
  }, { host })
})
