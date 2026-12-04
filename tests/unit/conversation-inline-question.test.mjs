/**
 * 工位内联对话的主动提问卡（P24）。
 *
 * 回归点：工位以前没有提问客户端，`ask_user_question` 只会显示成一条工具行，
 * 用户看不到选择卡，回合因此永远等不到答案。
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

test('工位受控会话里渲染提问卡，提交后调用 respond', async () => {
 const realInterval = globalThis.setInterval
 const realClear = globalThis.clearInterval
 globalThis.setInterval = () => 0
 globalThis.clearInterval = () => {}
 const submitted = []
 try {
  const fake = fakeReact()
  const batch = {
   conversationId: 'c1',
   rpcId: 'r1',
   questions: [{
    id: 'q1', question: '要哪种版式？', header: '版式', detail: null, multiSelect: false,
    options: [{ label: '杂志感', description: null }, { label: '极简', description: null }], intent: null,
   }],
  }
  const questions = {
   pending: async () => [batch],
   respond: async (_conversationId, _rpcId, answers, cancelled) => {
    submitted.push({ answers, cancelled })
    return true
   },
  }
  const comp = createInlineChat({
   React: fake.React,
   t: key => key,
   chat: {
    loadHistory: async () => { throw new Error('受控会话不应读历史') },
    stream: async () => {},
    cancel: async () => {},
   },
   questions,
   readDraft: () => '',
   onDraft: () => {},
  })
  fake.begin()
  let tree = comp({ session: { id: 'c1', turns: [turn('assistant', '旧回答', 'a1')] } })
  fake.effects.forEach(effect => effect())
  await tick()
  fake.begin()
  tree = comp({ session: { id: 'c1', turns: [turn('assistant', '旧回答', 'a1')] } })
  const card = find(tree, node => node.props?.batch?.rpcId === 'r1')
  assert.ok(card !== null, '工位必须把提问批次交给卡片组件')
  assert.equal(card.props.batch.questions[0].question, '要哪种版式？')

  card.props.onAnswer(card.props.batch, [{ id: 'q1', selected: ['杂志感'] }])
  await tick()
  assert.deepEqual(submitted[0].answers, [{ id: 'q1', selected: ['杂志感'] }])
  assert.equal(submitted[0].cancelled, undefined)
 } finally {
  globalThis.setInterval = realInterval
  globalThis.clearInterval = realClear
 }
})
