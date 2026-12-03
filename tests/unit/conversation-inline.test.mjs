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

function mount(options = {}) {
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
  chat: options.chat ?? chat,
  readDraft: () => draft,
  onDraft: value => { draft = value },
  ...(options.subscribeDraft === undefined ? {} : { subscribeDraft: options.subscribeDraft }),
  ...(options.stationKey === undefined ? {} : { stationKey: options.stationKey }),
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
  persisted: () => draft,
  enter: text => {
   const textarea = find(tree, node => node.type === 'textarea')
   textarea.props.onChange({ target: { value: text, selectionStart: text.length } })
   render()
   find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
  },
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

test('工位带 stationKey 时新建独立会话，不读首页当前会话', async () => {
 const fake = fakeReact()
 let loaded = 0
 let created = 0
 const chat = {
  loadHistory: async () => { loaded += 1; throw new Error('不应读当前会话') },
  createConversation: async () => {
   created += 1
   return { conversationId: 'iso-1', title: '', workspace: '', workspaces: [], turns: [turn('assistant', '隔离会话', 'a1')], sessions: [] }
  },
  stream: async () => {},
  cancel: async () => {},
 }
 const comp = createInlineChat({
  React: fake.React,
  t: key => key,
  chat,
  stationKey: 'iso-test',
  readDraft: () => '',
  onDraft: () => {},
 })
 fake.begin()
 let tree = comp({})
 fake.effects.forEach(effect => effect())
 await tick()
 fake.begin()
 tree = comp({})
 assert.equal(loaded, 0)
 assert.equal(created, 1)
 assert.notEqual(find(tree, node => node.children?.[0] === '隔离会话'), null)
})

test('受控 session 直接渲染历史，发送沿用该会话 id', async () => {
 const fake = fakeReact()
 const calls = []
 let draft = ''
 const chat = {
  loadHistory: async () => { throw new Error('受控会话不应再读当前历史') },
  stream: async (message, conversationId) => {
   calls.push({ message, conversationId })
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
 fake.begin()
 const tree = comp({ session: { id: 'c9', turns: [turn('user', '旧问题', 'u9'), turn('assistant', '旧回答', 'a9')] } })
 assert.ok(find(tree, node => node.children?.[0] === '旧回答') !== null, '要显示工作区选中的历史')

 const textarea = find(tree, node => node.type === 'textarea')
 draft = '继续'
 textarea.props.onChange({ target: { value: '继续', selectionStart: 2 } })
 textarea.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 await tick()
 assert.deepEqual(calls, [{ message: '继续', conversationId: 'c9' }])
})

test('输入由组件本地状态驱动：外部 readDraft 不更新也不回弹', () => {
 const box = mount()
 const textarea = find(box.tree(), node => node.type === 'textarea')
 // 只模拟浏览器输入，不调用 box.setDraft：旧实现会在这里回弹到空串。
 textarea.props.onChange({ target: { value: '继续输入', selectionStart: 4 } })
 box.render()
 const next = find(box.tree(), node => node.type === 'textarea')
 assert.equal(next.props.value, '继续输入')
 assert.equal(box.persisted(), '继续输入')
})

test('外部写草稿（示例卡/切工位）通过订阅同步进输入框', () => {
 let listener = null
 const box = mount({ subscribeDraft: fn => { listener = fn; return () => {} } })
 box.runEffects()
 listener('来自示例卡')
 box.render()
 const textarea = find(box.tree(), node => node.type === 'textarea')
 assert.equal(textarea.props.value, '来自示例卡')
})

test('工位收 run 帧就显示思考与工具行，不只剩正文（P21 回归）', async () => {
 const fake = fakeReact()
 let draft = ''
 let deliver = () => {}
 const chat = {
  loadHistory: async () => ({ conversationId: '', title: '', workspace: '', workspaces: [], turns: [], sessions: [] }),
  stream: async (message, conversationId, onFrame) => {
   deliver = onFrame
   onFrame({ kind: 'run', event: { type: 'thinking', turn: 1, step: 1, index: 0, text: '先想清楚版式', at: 1 } })
   onFrame({ kind: 'run', event: { type: 'tool', callId: 'c1', name: 'terminal', phase: 'call', args: '{"command":"ls"}', result: null, ok: null, at: 2 } })
   // 流还开着：回合没结束，提示行必须一直在。
   await new Promise(() => {})
  },
  cancel: async () => {},
 }
 const comp = createInlineChat({ React: fake.React, t: key => key, chat, readDraft: () => draft, onDraft: value => { draft = value } })
 fake.begin()
 let tree = comp({})
 fake.effects.forEach(effect => effect())
 await tick()
 fake.begin()
 tree = comp({})
 const textarea = find(tree, node => node.type === 'textarea')
 textarea.props.onChange({ target: { value: '做一个落地页', selectionStart: 5 } })
 fake.begin()
 tree = comp({})
 find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 await tick()
 fake.begin()
 tree = comp({})
 const hint = find(tree, node => node.props?.role === 'status')
 assert.ok(hint !== null, '运行期必须有单行提示')
 assert.match(hint.children?.[0] ?? '', /chat\.live\.tool/)
 // 过程行组件是注入 React 单独渲染的：直接检查到达渲染层的 items，避免依赖真实 DOM。
 const group = find(tree, node => typeof node.type === 'function' && node.props?.items?.length === 2)
 assert.ok(group !== null, '两条过程行要交给渲染层')
 assert.deepEqual(group.props.items.map(item => item.label), ['思考', '运行命令'])
 assert.equal(group.props.items[1].state, 'running')
 deliver({ kind: 'delta', text: '先写一版' })
 fake.begin()
 tree = comp({})
 assert.ok(find(tree, node => node.children?.[0] === '先写一版') !== null)
})

test('错误帧保留已生成正文，并给出原因（P21 回归）', async () => {
 const fake = fakeReact()
 let draft = ''
 let deliver = () => {}
 const chat = {
  loadHistory: async () => ({ conversationId: '', title: '', workspace: '', workspaces: [], turns: [], sessions: [] }),
  stream: async (message, conversationId, onFrame) => { deliver = onFrame },
  cancel: async () => {},
 }
 const comp = createInlineChat({ React: fake.React, t: key => key, chat, readDraft: () => draft, onDraft: value => { draft = value } })
 fake.begin()
 let tree = comp({})
 fake.effects.forEach(effect => effect())
 await tick()
 fake.begin()
 tree = comp({})
 find(tree, node => node.type === 'textarea').props.onChange({ target: { value: '继续', selectionStart: 2 } })
 fake.begin()
 tree = comp({})
 find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 deliver({ kind: 'delta', text: '写到一半' })
 deliver({ kind: 'error', code: 'STREAM', message: '上游断开' })
 await tick()
 fake.begin()
 tree = comp({})
 assert.ok(find(tree, node => node.children?.[0] === '写到一半') !== null, '部分正文不能消失')
 assert.ok(find(tree, node => node.type === 'p' && node.props?.className === 'dsdc-error') !== null)
})

test('回合未结束时再发第二条被拦住，并给出可见原因（P21 回归）', async () => {
 const fake = fakeReact()
 const calls = []
 let draft = ''
 const chat = {
  loadHistory: async () => ({ conversationId: '', title: '', workspace: '', workspaces: [], turns: [], sessions: [] }),
  stream: async (message, conversationId) => {
   calls.push(message)
   return new Promise(() => {})
  },
  cancel: async () => {},
 }
 const comp = createInlineChat({ React: fake.React, t: key => key, chat, readDraft: () => draft, onDraft: value => { draft = value } })
 fake.begin()
 let tree = comp({})
 fake.effects.forEach(effect => effect())
 await tick()
 fake.begin()
 tree = comp({})
 const textarea = find(tree, node => node.type === 'textarea')
 textarea.props.onChange({ target: { value: '第一条', selectionStart: 3 } })
 find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 // 第一回合还在跑时又敲了一条：不能被静默丢弃。
 find(tree, node => node.type === 'textarea').props.onChange({ target: { value: '第二条', selectionStart: 3 } })
 find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 await tick()
 fake.begin()
 tree = comp({})
 assert.equal(calls.length, 1)
 const banner = find(tree, node => node.type === 'p' && node.props?.className === 'dsdc-error')
 assert.ok(banner !== null)
 assert.match(banner.children?.[0] ?? '', /chat\.live\.busy/)
})

test('工位回读期间又发一条：旧历史不覆盖新回合（P21 回归）', async () => {
 const fake = fakeReact()
 const resolvers = []
 let draft = ''
 const chat = {
  loadHistory: () => new Promise(resolve => { resolvers.push(resolve) }),
  stream: async (message, conversationId, onFrame) => {
   onFrame({ kind: 'done', reply: `回复${message}`, stats: null, turn: turn('assistant', `回复${message}`, `a-${message}`) })
  },
  cancel: async () => {},
 }
 const comp = createInlineChat({ React: fake.React, t: key => key, chat, readDraft: () => draft, onDraft: value => { draft = value } })
 fake.begin()
 let tree = comp({})
 fake.effects.forEach(effect => effect())
 await tick()
 resolvers[0]({ conversationId: 'c1', title: '', turns: [] })
 await tick()
 fake.begin()
 tree = comp({})
 const type = text => {
  const textarea = find(tree, node => node.type === 'textarea')
  textarea.props.onChange({ target: { value: text, selectionStart: text.length } })
  fake.begin()
  tree = comp({})
  find(tree, node => node.type === 'textarea').props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
 }
 type('一')
 await tick()
 type('二')
 await tick()
 fake.begin()
 tree = comp({})
 assert.equal(resolvers.length, 3, '每回合结束后各回读一次')
 assert.ok(find(tree, node => node.props?.className === 'dsdc-thread') !== null)
 resolvers[1]({ conversationId: 'c1', title: '', turns: [turn('user', '一', 'u1')] })
 await tick()
 fake.begin()
 tree = comp({})
 // 旧快照只有一条；若被应用，新回合会消失。这里只断言不会回到 1 条。
 const thread = find(tree, node => node.props?.className === 'dsdc-thread')
 assert.equal(thread.children.length, 4, '旧快照不能覆盖本地回合')
})
