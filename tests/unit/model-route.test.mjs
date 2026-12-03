/**
 * 模型助手默认路由：偏好的读写校验 + 对话请求是否真的带上 `model`。
 *
 * 只测契约边界：非法形状一律回落"跟随宿主默认"，选了模型就随每回合下发。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { readPrefs, writePrefs } from '../../lib/design-prefs.js'
import { createChatClient } from '../../lib/chat-client.js'

function memoryStorage(seed = '') {
  const map = new Map()
  if (seed !== '') map.set('dsd.design.prefs', seed)
  return {
    get length() { return map.size },
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: key => map.delete(key),
    clear: () => map.clear(),
    key: index => [...map.keys()][index] ?? null,
  }
}

test('合法的模型路由被读回；写一次后仍是同一对 provider/model', () => {
  const storage = memoryStorage()
  const base = readPrefs(storage)
  const ok = writePrefs({ ...base, modelRoute: { provider: 'deepseek-official', model: 'deepseek-flash' } }, storage)
  assert.equal(ok, true)
  assert.deepEqual(readPrefs(storage).modelRoute, { provider: 'deepseek-official', model: 'deepseek-flash' })
})

test('非法模型路由逐项丢弃：缺字段、空串、根本不是对象', () => {
  for (const raw of ['{"modelRoute":{"provider":"p"}}', '{"modelRoute":{"provider":"","model":"m"}}', '{"modelRoute":"p:m"}', '{"modelRoute":null}']) {
    assert.equal(readPrefs(memoryStorage(raw)).modelRoute, null, `不该接受的形状：${raw}`)
  }
})

test('选了模型后对话流把 model 一起下发；没选则不带这个字段', async () => {
  const previous = globalThis.localStorage
  const storage = memoryStorage()
  globalThis.localStorage = storage
  try {
    writePrefs({ ...readPrefs(storage), modelRoute: { provider: 'deepseek-official', model: 'deepseek-flash' } }, storage)
    const bodies = []
    const fetchImpl = async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')))
      return { ok: false, status: 503, json: async () => ({ error: { code: 'NO_MODEL', message: 'no model' } }) }
    }
    const client = createChatClient({ fetchImpl })
    await client.stream('你好', 'c-1', () => {}, new AbortController().signal)
    assert.deepEqual(bodies[0], { message: '你好', conversationId: 'c-1', model: { provider: 'deepseek-official', model: 'deepseek-flash' } })

    writePrefs({ ...readPrefs(storage), modelRoute: null }, storage)
    await client.stream('你好', 'c-1', () => {}, new AbortController().signal)
    assert.deepEqual(bodies[1], { message: '你好', conversationId: 'c-1' })
  } finally {
    if (previous === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previous
  }
})
