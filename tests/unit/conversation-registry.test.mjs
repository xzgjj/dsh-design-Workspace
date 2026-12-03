/**
 * 会话记忆隔离（P18）：首页与四个工位各记各的 conversationId。
 *
 * 不读消息正文，只验证键隔离、空值清除和 localStorage 缺失时的进程内兜底。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { recallConversation, rememberConversation } from '../../lib/conversation-registry.js'

test('不同入口的会话 id 互不覆盖', () => {
  rememberConversation('home', 'H1')
  rememberConversation('station:ppt', 'P1')
  rememberConversation('station:page', 'G1')
  assert.equal(recallConversation('home'), 'H1')
  assert.equal(recallConversation('station:ppt'), 'P1')
  assert.equal(recallConversation('station:page'), 'G1')
  assert.equal(recallConversation('station:card'), '')
  assert.equal(recallConversation('station:text'), '')
})

test('清空只影响指定入口', () => {
  rememberConversation('station:card', 'C1')
  rememberConversation('station:card', '')
  assert.equal(recallConversation('station:card'), '')
  assert.equal(recallConversation('station:page'), 'G1')
})

test('没有 localStorage 时由进程内 Map 兜底', () => {
  assert.equal(typeof localStorage, 'undefined')
  rememberConversation('station:text', 'T1')
  assert.equal(recallConversation('station:text'), 'T1')
})
