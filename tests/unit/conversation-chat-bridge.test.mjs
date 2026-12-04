/**
 * 对话共享原语单测（P31-D）。
 *
 * 锁两件事：就绪桥在会话 id 未回来时不吞批注、回来后补发一次；
 * 停靠入参拼装只在依赖存在时附加字段，缺省不塞 undefined 键。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { makeReadyBridge } from '../../lib/chat-hooks.js'
import { browserDockArgs } from '../../lib/browser-dock.js'

test('会话 id 未回来时批注留在待发位，下一次就绪补发一次', () => {
 const inlineApiRef = { current: null }
 const pendingRef = { current: '把这一页标题改短' }
 const sent = []
 const onReady = makeReadyBridge(inlineApiRef, pendingRef)

 const first = { conversationId: '', send: text => sent.push(text) }
 onReady(first)
 assert.equal(inlineApiRef.current, first)
 assert.deepEqual(sent, [])
 assert.equal(pendingRef.current, '把这一页标题改短')

 onReady({ conversationId: 'c-1', send: text => sent.push(text) })
 assert.deepEqual(sent, ['把这一页标题改短'])
 assert.equal(pendingRef.current, '')
})

test('没有待发批注时只交出发送面，不误发空串', () => {
 const inlineApiRef = { current: null }
 const pendingRef = { current: '' }
 const sent = []
 makeReadyBridge(inlineApiRef, pendingRef)({ conversationId: 'c-1', send: text => sent.push(text) })
 assert.deepEqual(sent, [])
 assert.equal(inlineApiRef.current.conversationId, 'c-1')
})

test('停靠入参：可选依赖缺省时不出现对应键', () => {
 const base = { React: { createElement: () => null }, t: text => text, fetchImpl: async () => null }
 const args = { kind: 'card', inlineApiRef: { current: null }, pendingRef: { current: '' }, openChat: () => undefined }
 const only = browserDockArgs(base, args)
 assert.equal('chat' in only, false)
 assert.equal('sessions' in only, false)
 assert.equal('openPreview' in only, false)
 assert.equal('showWorkspace' in only, false)
 assert.equal(only.kind, 'card')

 const full = browserDockArgs(
  { ...base, chat: { send: () => undefined }, sessions: { pickFolder: async () => null }, openPreview: () => undefined },
  { ...args, showWorkspace: true },
 )
 assert.equal('chat' in full, true)
 assert.equal('sessions' in full, true)
 assert.equal('openPreview' in full, true)
 assert.equal(full.showWorkspace, true)
})
