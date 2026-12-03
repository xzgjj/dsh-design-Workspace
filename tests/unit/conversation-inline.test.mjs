/**
 * 工位内联对话单测（P16）。
 *
 * 回归点：第一轮结束后必须回读历史拿到宿主真实 conversationId，
 * 否则第二轮会另起会话，工位看起来"多轮但每轮都失忆"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createInlineChat } from '../../lib/conversation-inline.js'

function fakeReact() {
 const states = []
 const refs = []
 const effects = []
 let cursor = 0
 const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
  useState: initial => {
   const index = cursor++
   if (!(index in states)) states[index] = initial
   return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next }]
  },
  useRef: initial => {
   const index = cursor++
   if (!(index in refs)) refs[index] = { current: initial }
   return refs[index]
  },
  useEffect: effect => {
   const index = cursor++
   if (!(index in effects)) effects[index] = effect
  },
 }
 return { React, begin: () => { cursor = 0 }, effects }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

function turn(role, text, id) {
 return { id, role, text, at: 1, model: null, context: [], trace: [], stats: null, activity: [], state: 'ok', reason: null, truncated: false }
}

function find(node, predicate) {
 if (node === null || typeof node !== 'object') return null
 if (predicate(node)) return node
 for (const child of node.children ?? []) {
  const hit = find(child, predicate)
  if (hit !== null) return hit
 }
 return null
}

function mount() {
 const fake = fakeReact()
 const calls = []
 let draft = ''
 let historyId = ''
 let historyTurns = []
 const full = [turn('user', '第一轮', 'u1'), turn('assistant', '收到', 'a1')]
 const chat = {
  loadHistory: async () => ({ conversationId: historyId, title: '', workspace: '', workspaces: [], turns: historyTurns, sessions: [] }),
  stream: async (message, conversationId, onFrame) => {
   calls.push({ message, conversationId })
   // 宿主先落库再发 done；回读历史必须能拿到新 id。
   historyId = 'c1'
   historyTurns = full
   onFrame({ kind: 'done', reply: '收到', stats: null, turn: turn('assistant', '收到', 'a1') })
  },
  cancel: async () => {},
 }
 const comp = createInlineChat({
  React: fake.React,
  t: key => key,
  chat,
  readDraft: () => draft,
  onDraft: value => { draft = value },
 })
 let tree = null
 const render = () => { fake.begin(); tree = comp(); return tree }
 render()
 return {
  calls,
  render,
  tree: () => tree,
  runEffects: () => fake.effects.forEach(effect => effect()),
  setDraft: value => { draft = value },
 }
}

test('第一轮后回读 conversationId，第二轮续同一会话', async () => {
 const box = mount()
 box.runEffects()
 await tick()
 box.render()

 const textarea = find(box.tree(), node => node.type === 'textarea')
 box.setDraft('第一轮')
 textarea.props.onChange({ target: { value: '第一轮', selectionStart: 3 } })
 textarea.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 await tick()
 await tick()
 box.render()
 assert.equal(box.calls[0].conversationId, '')

 // 第二轮：草稿清空后重新输入，必须带 c1。
 const second = find(box.tree(), node => node.type === 'textarea')
 assert.equal(second.props.value, '')
 box.setDraft('第二轮')
 second.props.onChange({ target: { value: '第二轮', selectionStart: 3 } })
 second.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 await tick()
 await tick()
 assert.equal(box.calls.length, 2)
 assert.equal(box.calls[1].conversationId, 'c1')
 assert.equal(box.calls[1].message, '第二轮')
})
