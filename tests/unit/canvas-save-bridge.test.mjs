/**
 * 页内保存桥单测（P29）。
 *
 * 桥是"宿主唯一能看见画布保存进度的通道"：接管防抖定时器、观察保存请求、等待落盘。
 * 这里用假 window 形状驱动，不需要浏览器，也不碰 vendor 源码。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { attachSaveBridgeLifecycle, createSaveBridge } from '../../lib/canvas-save-bridge.js'

const ENDPOINT = '/des-design/api/canvas/drawai/save'

/** 一份"可读两次"的回执：clone 给桥看，原体留给 vendor。 */
function reply(payload, { onceOnly = true } = {}) {
  const body = JSON.stringify(payload)
  let used = 0
  return {
    clone: () => ({ json: async () => JSON.parse(body) }),
    json: async () => {
      used += 1
      if (onceOnly && used > 1) throw new Error('body already used')
      return JSON.parse(body)
    },
  }
}

/** 最小注入面：真定时器、可编排的响应。 */
function harness(next = () => reply({ ok: true, revision: 'abc123456789', absolute: '/canvas-files/a.drawai', bytes: 12 })) {
  const posts = []
  const calls = []
  return {
    posts,
    calls,
    env: {
      post: message => posts.push(message),
      fetchImpl: async (input, init) => {
        calls.push({ input, init })
        return next(input, init)
      },
      setTimeout: (handler, ms) => setTimeout(handler, ms),
      clearTimeout: handle => clearTimeout(handle),
    },
  }
}

test('短定时器（防抖级）会被登记，状态立刻变成 pending', () => {
  const { env } = harness()
  const bridge = createSaveBridge(env)
  bridge.timeout(() => undefined, 300)
  assert.equal(bridge.status().pending, true)
})

test('长定时器不接管（提前触发会改语义），也不算 pending', () => {
  const { env } = harness()
  const bridge = createSaveBridge(env)
  let fired = false
  bridge.timeout(() => { fired = true }, 3000)
  assert.equal(bridge.status().pending, false)
  bridge.dispose()
  assert.equal(fired, false)
})

test('flush 立刻执行挂起的防抖，并等到请求落地才回执', async () => {
  const { env } = harness()
  const bridge = createSaveBridge(env)
  let ran = 0
  bridge.timeout(() => {
    ran += 1
    void bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ path: '/canvas-files/a.drawai', revision: 'abc', doc: { nodes: [], edges: [] } }) })
  }, 300)

  const result = await bridge.flush()
  assert.equal(ran, 1)
  assert.equal(result.ok, true)
  assert.equal(result.revision, 'abc123456789')
  assert.equal(bridge.status().kind, 'saved')
  assert.equal(bridge.status().pending, false)
})

test('桥只看回执、不吞 body：返回给 vendor 的仍是同一个响应对象', async () => {
  const original = reply({ ok: true, revision: 'abc123456789', absolute: '/canvas-files/a.drawai' })
  const { env } = harness(() => original)
  const bridge = createSaveBridge(env)

  const returned = await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ path: '/canvas-files/a.drawai', revision: '', doc: { nodes: [], edges: [] } }) })
  assert.equal(returned, original)
  // vendor 随后自己还要读一次 body：这里必须还能读，不能被桥用掉。
  const body = await returned.json()
  assert.equal(body.ok, true)
})

test('read 回执区分"还没画过"与"已存在"', async () => {
  const { env } = harness(() => reply({ ok: true, exists: false, revision: '' }))
  const bridge = createSaveBridge(env)
  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'read', path: '/canvas-files/a.drawai' }) })
  assert.equal(bridge.status().kind, 'unbound')

  const second = harness(() => reply({ ok: true, exists: true, revision: 'rev000111222', absolute: '/canvas-files/a.drawai' }))
  const bridge2 = createSaveBridge(second.env)
  await bridge2.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'read', path: '/canvas-files/a.drawai' }) })
  assert.equal(bridge2.status().kind, 'idle')
  assert.equal(bridge2.status().revision, 'rev000111222')
  assert.equal(bridge2.status().path, '/canvas-files/a.drawai')
})

test('409 记成冲突而不是普通失败；此后再 flush 也不放行', async () => {
  const { env } = harness(() => reply({ ok: false, error: 'revision conflict', code: 'REVISION_CONFLICT' }))
  const bridge = createSaveBridge(env)
  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ path: '/canvas-files/a.drawai', revision: 'old', doc: { nodes: [], edges: [] } }) }).catch(() => undefined)

  assert.equal(bridge.status().kind, 'conflict')
  assert.equal(bridge.status().error, 'revision conflict')

  // 失败之后 vendor 会把 dirty 留在自己手里，桥没有安全的重试手段：必须如实拒绝放行。
  const result = await bridge.flush()
  assert.equal(result.ok, false)
  assert.equal(result.error, 'revision conflict')
})

test('回执不是 JSON 也要算失败，不静默放过', async () => {
  const { env } = harness(() => ({ clone: () => ({ json: async () => { throw new SyntaxError('bad json') } }), json: async () => ({}) }))
  const bridge = createSaveBridge(env)
  await bridge.flush().catch(() => undefined)
  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ path: '/x.drawai', revision: '', doc: {} }) }).catch(() => undefined)
  // 桥自己不抛：peek 失败被收成一次 failed。
  assert.equal(bridge.status().kind, 'failed')
})

test('保存端点之外、非 POST、非保存类动作一律直通且不动状态', async () => {
  const { env, calls, posts } = harness()
  const bridge = createSaveBridge(env)
  const baseline = posts.length

  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'list' }) })
  await bridge.fetch(`${ENDPOINT}?x=1`, { method: 'GET' })
  await bridge.fetch('/des-design/api/status')

  assert.equal(calls.length, 3)
  assert.equal(bridge.status().kind, 'unbound')
  assert.equal(posts.length, baseline)
})

test('工程内新建：把工程 id 附在 create 请求上，其它动作不动', async () => {
  const { env, calls } = harness(() => reply({ ok: true, path: '/projects/des-p1/canvas/drawai/x.drawai' }))
  const bridge = createSaveBridge(env)
  bridge.setTarget({ projectId: 'des-p1' })

  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'create', name: '画布A' }) })
  const sent = JSON.parse(calls[0].init.body)
  assert.equal(sent.projectId, 'des-p1')
  assert.equal(sent.name, '画布A')

  await bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'read', path: '/projects/des-p1/canvas/drawai/x.drawai' }) })
  assert.equal(JSON.parse(calls[1].init.body).projectId, undefined)
})

test('请求带工程 id 时不重复附；网络异常记一次 failed 且原样抛出', async () => {
  const { env, calls } = harness(() => { throw new Error('ECONNRESET') })
  const bridge = createSaveBridge(env)
  bridge.setTarget({ projectId: 'des-p1' })

  await assert.rejects(
    bridge.fetch(ENDPOINT, { method: 'POST', body: JSON.stringify({ action: 'create', name: 'x', projectId: 'des-p2' }) }),
    /ECONNRESET/,
  )
  assert.equal(JSON.parse(calls[0].init.body).projectId, 'des-p2')
  assert.equal(bridge.status().kind, 'failed')
  assert.equal(bridge.status().error, 'ECONNRESET')
})

test('dispose 取消所有挂起的防抖，释放后不再是 pending', async () => {
  const { env } = harness()
  const bridge = createSaveBridge(env)
  let ran = false
  bridge.timeout(() => { ran = true }, 200)
  bridge.dispose()
  await new Promise(resolve => setTimeout(resolve, 260))
  assert.equal(ran, false)
  assert.equal(bridge.status().pending, false)
})

test('生命周期：pagehide / 隐藏页立刻落盘；beforeunload 只在还有未落盘改动时拦一下', () => {
  const { env } = harness()
  const bridge = createSaveBridge(env)
  const handlers = {}
  attachSaveBridgeLifecycle(bridge, { addEventListener: (type, handler) => { handlers[type] = handler } })

  let ran = 0
  // 一条"还没到点的 300ms 防抖"：pagehide 必须让它立刻执行，而不是等 300ms。
  bridge.timeout(() => { ran += 1 }, 300)
  handlers.pagehide({})
  assert.equal(ran, 1)

  const hidden = []
  bridge.timeout(() => hidden.push(1), 300)
  const previous = globalThis.document
  globalThis.document = { visibilityState: 'hidden' }
  handlers.visibilitychange({})
  delete globalThis.document
  if (previous !== undefined) globalThis.document = previous
  assert.deepEqual(hidden, [1])

  let prevented = 0
  bridge.timeout(() => undefined, 300)
  handlers.beforeunload({ preventDefault: () => { prevented += 1 } })
  assert.equal(prevented, 1)

  bridge.dispose()
  handlers.beforeunload({ preventDefault: () => { prevented += 1 } })
  assert.equal(prevented, 1)
})
