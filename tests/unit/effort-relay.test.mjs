/**
 * 思考档中继单测（`EffortRelay`，`rea-mount.ts`）。
 *
 * vendor 路由不解析 `reasoningEffort`，挂载层在转发前记、组装回合时取一次：
 * 不跨轮残留，新会话空 id 可回落一次。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { EffortRelay } from '../../lib/host/index.js'

test('按会话记住并取走一次', () => {
  const relay = new EffortRelay()
  relay.remember('c1', 'high')
  assert.equal(relay.take('c1'), 'high')
  assert.equal(relay.take('c1'), undefined)
})

test('非法值被忽略：非字符串、空白、超长', () => {
  const relay = new EffortRelay()
  relay.remember('c1', 42)
  relay.remember('c1', '   ')
  relay.remember('c1', 'x'.repeat(40))
  assert.equal(relay.take('c1'), undefined)
})

test('空 id 的档位只给空 id 回合：带 id 的会话不能冒领', () => {
  const relay = new EffortRelay()
  relay.remember(undefined, 'medium')
  // P36：曾经"回落到任意会话"，导致并发会话互相冒领档位；现在只按精确键取。
  assert.equal(relay.take('assigned-id'), undefined)
  assert.equal(relay.take(undefined), 'medium')
  assert.equal(relay.take(undefined), undefined)
})
