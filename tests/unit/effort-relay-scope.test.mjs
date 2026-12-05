/**
 * 思考档中继的边界语义（P36）。
 *
 * 与 `effort-relay.test.mjs` 互补：那份测"记住/取走"，这份测
 * "清理只清自己"和"取走后不留残余"——残留与误删都会让档位串会话。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { EffortRelay } from '../../lib/host/index.js'

test('取走即清空：同一会话连取两次，第二次为空', () => {
  const relay = new EffortRelay()
  relay.remember('c1', 'high')
  assert.equal(relay.take('c1'), 'high')
  assert.equal(relay.size, 0)
  assert.equal(relay.take('c1'), undefined)
})

test('forget 只清精确键：别的会话与空 id 占位不受影响', () => {
  const relay = new EffortRelay()
  relay.remember('c1', 'high')
  relay.remember('c2', 'low')
  relay.remember(undefined, 'medium')
  relay.forget('c1')
  assert.equal(relay.take('c1'), undefined)
  assert.equal(relay.take('c2'), 'low')
  // 空串键属于"没带 id"的那条回合，别的会话不能顺手删掉、也不能冒领。
  assert.equal(relay.take('c3'), undefined)
  assert.equal(relay.take(undefined), 'medium')
})

test('空 id 只服务空 id 的回合：不会回落到任意会话', () => {
  const relay = new EffortRelay()
  relay.remember(undefined, 'high')
  // 带 id 的回合不该冒领"没带 id 那条请求"的档位。
  assert.equal(relay.take('c-other'), undefined)
  assert.equal(relay.take(undefined), 'high')
  assert.equal(relay.size, 0)
})
