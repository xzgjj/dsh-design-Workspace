/**
 * 对话工作台的载体适配单测：前缀改写与文案回落。
 *
 * 组件本身是 vendor 的 rea workbench（React FC），不在单测里渲染；
 * 这里只锁两处"我们自己写的逻辑"：请求前缀与缺键文案。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createPrefixedFetch, createTranslate } from '../../lib/conversation-prefix.js'

test('fetch 前缀把 /rea/api/* 改写到插件域', async () => {
  const calls = []
  const upstream = async (input, init) => {
    calls.push({ input, init })
    return { ok: true, status: 200, json: async () => ({ ok: true }) }
  }
  const fetchImpl = createPrefixedFetch(upstream)
  await fetchImpl('/rea/api/status', { cache: 'no-store' })
  await fetchImpl('/rea/api/chat/stream', { method: 'POST' })
  assert.deepEqual(
    calls.map(call => call.input),
    ['/des-design/api/rea/api/status', '/des-design/api/rea/api/chat/stream'],
  )
  assert.equal(calls[0].init.cache, 'no-store')
})

test('前缀可按调用方自定义，便于换宿主域', async () => {
  const seen = []
  const fetchImpl = createPrefixedFetch(async input => {
    seen.push(input)
    return { ok: true, status: 200, json: async () => ({}) }
  }, '/x/api')
  await fetchImpl('/rea/api/models')
  assert.deepEqual(seen, ['/x/api/rea/api/models'])
})

test('文案优先取 rea 字典，缺失键回落到插件命名空间', () => {
  const fallbackKeys = []
  const t = createTranslate(key => {
    fallbackKeys.push(key)
    return `dsd:${key}`
  })
  // rea 字典里存在的键必须命中，不能外泄成长串 key。
  const known = t('tabs.chat')
  assert.notEqual(known, 'tabs.chat')
  assert.equal(typeof known, 'string')
  // 不存在的键走宿主命名空间。
  assert.equal(t('no.such.key.rea'), 'dsd:no.such.key.rea')
  assert.deepEqual(fallbackKeys, ['no.such.key.rea'])
})
