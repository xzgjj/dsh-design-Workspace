/**
 * 首页对话流回归：fetch 必须绑定到全局接收者（B-01）。
 *
 * 现场错误的原文是
 * `Failed to execute 'fetch' on 'Window': Illegal invocation`：
 * 把 `window.fetch` 存进 deps 对象后，`deps.fetchImpl(...)` 的接收者变成 deps，
 * 浏览器判定调用非法。这几条用例锁住"绑定一次、挂哪都能调"的行为。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { bindFetch } from '../../lib/client-fetch.js'

/** 模拟浏览器原生 fetch：接收者不是全局对象就抛 Illegal invocation。 */
function strictFetch() {
  return function nativeFetch(input) {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation")
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, data: { input } }),
    })
  }
}

test('未绑定直接挂到对象上会抛 Illegal invocation（复现现场）', () => {
  const deps = { fetchImpl: strictFetch() }
  // 同步抛：原生 fetch 在进入 Promise 之前就判定接收者非法。
  assert.throws(() => deps.fetchImpl('/des-design/api/rea/chat/stream'), /Illegal invocation/)
})

test('绑定后以 globalThis 为接收者，直接调用可成功', async () => {
  const bound = bindFetch(strictFetch())
  const response = await bound('/des-design/api/rea/chat/stream', { method: 'POST' })
  assert.equal(response.ok, true)
  const body = await response.json()
  assert.equal(body.data.input, '/des-design/api/rea/chat/stream')
})

test('绑定后挂到对象上再调用，接收者仍不变成对象', async () => {
  const deps = { fetchImpl: bindFetch(strictFetch()) }
  const response = await deps.fetchImpl('/des-design/api/rea/status')
  assert.equal(response.status, 200)
})

test('没有 fetch 时返回明确拒绝，而不是在调用点抛 TypeError', async () => {
  const saved = globalThis.fetch
  try {
    // Node 的 fetch 是可变属性；置空即可模拟"环境没有 fetch"。
    globalThis.fetch = undefined
    const bound = bindFetch()
    await assert.rejects(() => bound('/x'), /does not provide fetch/)
  } finally {
    globalThis.fetch = saved
  }
})
