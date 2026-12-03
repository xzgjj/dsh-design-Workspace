/**
 * 内联对话装配单测（P20）。
 *
 * 回归点：组件类型缓存必须按工位隔离。同一份 cache 从首页切到工位时若不重建，
 * 闭包里捕获的 `readDraft` 仍指向首页草稿，工位输入会显示/写回上一页内容。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { ensureInlineComponent } from '../../lib/conversation-inline-host.js'

function storeWith(page, draft) {
  let current = { page, draft }
  const listeners = new Set()
  return {
    get: () => current,
    setDraft: value => {
      current = { ...current, draft: value }
      for (const listener of listeners) listener(current)
    },
    subscribe: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    go: next => {
      current = { ...current, page: next }
    },
  }
}

test('同一份 cache 换工位时重建组件类型', () => {
  const store = storeWith('home', 'home draft')
  const deps = { React: {}, t: key => key, chat: {}, store }
  const cache = { current: null }

  const home = ensureInlineComponent(deps, cache)
  assert.notEqual(home, null)
  store.go('ppt')
  const ppt = ensureInlineComponent(deps, cache)
  assert.notEqual(ppt, home)
  store.go('page')
  const page = ensureInlineComponent(deps, cache)
  assert.notEqual(page, ppt)
})

test('没有对话客户端时返回 null，不建缓存', () => {
  const store = storeWith('home', '')
  const cache = { current: null }
  assert.equal(ensureInlineComponent({ React: {}, t: key => key, store }, cache), null)
  assert.equal(cache.current, null)
})
