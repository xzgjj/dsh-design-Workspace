/**
 * 消息流自动跟随的纯函数（P18）。
 *
 * 用户停在底部时跟随流式输出；往上翻历史时暂停，回到底部再恢复。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { isNearBottom, bottomOf, FOLLOW_THRESHOLD, scrollNodeOf } from '../../lib/conversation-scroll.js'

test('贴底时继续跟随', () => {
  assert.equal(isNearBottom(500, 1000, 500), true)
  assert.equal(isNearBottom(480, 1000, 500), true, '24px 容差内也算底部')
})

test('上翻超过容差后暂停跟随', () => {
  assert.equal(isNearBottom(400, 1000, 500), false)
  assert.equal(isNearBottom(0, 1000, 500), false, '停在顶部不应抢滚动')
})

test('内容未超出视口时始终视为底部', () => {
  assert.equal(isNearBottom(0, 300, 500), true)
})

test('跟随目标就是内容底部', () => {
  assert.equal(bottomOf(1000), 1000)
  assert.equal(FOLLOW_THRESHOLD, 24)
})

test('消息流自身不滚动时，向上找到真正滚动的页面容器', () => {
  const previous = globalThis.getComputedStyle
  globalThis.getComputedStyle = node => ({ overflowY: node.__overflow ?? 'auto' })
  const outer = { scrollTop: 120, scrollHeight: 900, clientHeight: 600, parentElement: null, __overflow: 'auto' }
  const thread = { scrollTop: 0, scrollHeight: 640, clientHeight: 640, parentElement: outer, __overflow: 'auto' }
  assert.equal(scrollNodeOf(thread), outer, '线程自身 scrollHeight=clientHeight，应落到外层')
  const hidden = { scrollTop: 0, scrollHeight: 900, clientHeight: 600, parentElement: null, __overflow: 'visible' }
  assert.equal(scrollNodeOf(hidden), null, '不滚动的祖先不算容器')
  globalThis.getComputedStyle = previous
})
