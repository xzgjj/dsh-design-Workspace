/**
 * 传输层 SSE 回归（P35-S4）。
 *
 * 现场：桌面版发 "hi"，助手气泡一直是空的，界面无报错。直连宿主端口复现为
 * `200 + text/event-stream + 0 字节`，1.8 ms 就结束。
 *
 * 根因在传输层：`createNodeHandler` 用 `req.once('close')` 当"客户端断开"信号，
 * 而 Node ≥ 16 的 `IncomingMessage` 在请求体读完时就发 `close`。于是每个 POST
 * 一进 handler，`request.signal` 就已经是 aborted；P35 新增的
 * "已取消就同步 abort 传输"把它变成"SSE 一帧都不发"。
 *
 * 之前的 E2E 全部走 `app.fetch(new Request(...))`，绕过了传输层，所以没抓住。
 * 这个文件必须走**真实 socket**：`apply()` + 真实 `http.Server`。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../../lib/host/index.js'
import { createFakeHarness } from '../helpers/fake-harness.mjs'

const MODEL = { provider: 'fake', model: 'fake-1' }

async function boot(turns) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-sse-'))
  const harness = createFakeHarness(turns)
  let route
  const cleanups = []
  const ctx = {
    webServer: {
      register(candidate) {
        route = candidate
        const dispose = () => {
          route = undefined
        }
        cleanups.push(dispose)
        return dispose
      },
    },
    get(name) {
      if (name === 'agents') return harness.factory
      if (name === 'agentDefaultModel') return { currentSelection: () => MODEL }
      return undefined
    },
    effect(callback) {
      const dispose = callback()
      cleanups.push(dispose)
      return dispose
    },
  }
  apply(ctx, { dataDir })

  const server = createServer((req, res) => {
    void route?.handler(req, res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  const base = `http://127.0.0.1:${port}`

  const json = async (path, init) => {
    const response = await fetch(`${base}${path}`, init)
    return { status: response.status, body: await response.json() }
  }
  const postJson = (path, body) => json(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

  return {
    port,
    base,
    harness,
    json,
    postJson,
    async close() {
      server.close()
      await once(server, 'close')
      for (const dispose of cleanups) dispose()
      await rm(dataDir, { recursive: true, force: true }).catch(() => undefined)
    },
  }
}

/** 新建一条对话，返回宿主分配的 id。 */
async function newConversation(app) {
  const history = await app.postJson('/des-design/api/rea/chat/history', {})
  assert.equal(history.status, 200, JSON.stringify(history.body))
  const conversationId = history.body.data.conversationId
  assert.match(conversationId, /^c-/)
  return conversationId
}

function streamInit(conversationId, message) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ conversationId, message, model: MODEL }),
  }
}

/** 逐块读 SSE，返回完整文本；`signal` 用于中途断开。 */
async function readStream(url, init, signal) {
  const response = await fetch(url, { ...init, signal })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  while (true) {
    const chunk = await reader.read()
    if (chunk.done) break
    text += decoder.decode(chunk.value, { stream: true })
  }
  return text
}

test('POST 带请求体的 SSE 回合必须真的流出帧（回归：200 + 0 字节）', async () => {
  const app = await boot([{ text: '你好，我是助手。' }])
  try {
    const conversationId = await newConversation(app)
    const text = await readStream(
      `${app.base}/des-design/api/rea/chat/stream`,
      streamInit(conversationId, 'hi'),
    )
    assert.ok(text.length > 0, 'SSE 一帧都没有：请求信号在进入路由前就被判定为已取消')
    assert.match(text, /event: delta/)
    assert.match(text, /你好，我是助手。/)
    assert.match(text, /event: done/)

    const history = await app.json(`/des-design/api/rea/chat/history?conversation=${encodeURIComponent(conversationId)}`)
    const turns = history.body.data.turns
    assert.equal(turns.at(-1).role, 'assistant')
    assert.equal(turns.at(-1).text, '你好，我是助手。')
  } finally {
    await app.close()
  }
})

test('思考档随请求下发，必须到 agent 的 model.select（不能被转发层提前取走）', async () => {
  const app = await boot([{ text: '收到。' }])
  try {
    const conversationId = await newConversation(app)
    const init = streamInit(conversationId, '给我深思一下')
    init.body = JSON.stringify({ ...JSON.parse(init.body), reasoningEffort: 'high' })
    const text = await readStream(`${app.base}/des-design/api/rea/chat/stream`, init)
    assert.match(text, /event: done/)

    const effort = app.harness.modelSelections.at(-1)
    assert.equal(effort?.reasoningEffort, 'high', '思考档没到 agent：转发层的 finally 把待用值提前取走了')
  } finally {
    await app.close()
  }
})

test('客户端中途断开只停传输，回合继续落盘且下一轮可续', async () => {
  const app = await boot([
    { pauseMs: 120, text: '慢回合的完整回答。' },
    { text: '第二轮。' },
  ])
  try {
    const conversationId = await newConversation(app)
    const controller = new AbortController()
    const started = readStream(
      `${app.base}/des-design/api/rea/chat/stream`,
      streamInit(conversationId, '开始一个慢回合'),
      controller.signal,
    ).catch(() => undefined)
    await new Promise(resolve => setTimeout(resolve, 40))
    controller.abort()
    await started

    // 回合已经离开传输层，等它跑完再读历史。
    await new Promise(resolve => setTimeout(resolve, 400))
    const history = await app.json(`/des-design/api/rea/chat/history?conversation=${encodeURIComponent(conversationId)}`)
    const turns = history.body.data.turns
    assert.equal(turns.at(-1).role, 'assistant')
    assert.equal(turns.at(-1).text, '慢回合的完整回答。')
    assert.notEqual(turns.at(-1).state, 'error', '断线不该把回合判成失败')

    const second = await readStream(
      `${app.base}/des-design/api/rea/chat/stream`,
      streamInit(conversationId, '再来一轮'),
    )
    assert.match(second, /第二轮。/)
  } finally {
    await app.close()
  }
})
