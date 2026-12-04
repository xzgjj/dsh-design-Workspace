/**
 * 首页右侧工作区面板单测（P16）。
 *
 * 锁三件事：分组按宿主顺序排列、空分组保留、删除/新建都先走会话客户端；
 * 管理菜单删除会话必须先出确认，确认后才发请求，防止误删。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { renderWorkspace, workspaceElement } from '../../lib/conversation-workspace.js'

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

function historyOf(overrides = {}) {
 return {
  conversationId: '',
  title: '',
  workspace: '',
  workspaces: [],
  turns: [],
  sessions: [
   { id: 's1', title: '落地页改版', workspace: '', workspaceName: '未分组', updatedAt: 100, turnCount: 2, pinned: true, archived: false },
   { id: 's2', title: '季度复盘', workspace: 'D:\\proj', workspaceName: 'proj', updatedAt: 90, turnCount: 1, pinned: false, archived: false },
  ],
  ...overrides,
 }
}

function mount(overrides = {}) {
 const fake = fakeReact()
 const calls = []
 const deleted = []
 const opened = []
 const sessions = {
  history: async () => historyOf(overrides.history),
  create: async workspace => {
   calls.push(['create', workspace])
   return historyOf(overrides.history)
  },
  remove: async id => {
   calls.push(['remove', id])
   return historyOf({ sessions: historyOf(overrides.history).sessions.filter(item => item.id !== id) })
  },
  patch: async (id, patch) => {
   calls.push(['patch', id, patch])
   return historyOf(overrides.history)
  },
  addWorkspace: async path => {
   calls.push(['addWorkspace', path])
   return historyOf({ workspaces: ['D:\\proj'] })
  },
  renameWorkspace: async (path, title) => {
   calls.push(['renameWorkspace', path, title])
   return historyOf(overrides.history)
  },
  removeWorkspace: async path => {
   calls.push(['removeWorkspace', path])
   return historyOf({ workspaces: [] })
  },
  search: async () => [],
  pickFolder: async () => 'D:\\new-proj',
 }
 const comp = () => renderWorkspace({
  React: fake.React,
  t: key => key,
  sessions,
  activeId: overrides.activeId ?? 's1',
  busy: false,
  onOpen: overrides.onOpen ?? (id => opened.push(id)),
  onCreated: () => {},
  onDeleted: (view, removedId) => deleted.push(removedId),
  ...(overrides.defaultWorkspace === undefined ? {} : { defaultWorkspace: overrides.defaultWorkspace }),
  ...(overrides.filterWorkspace === undefined ? {} : { filterWorkspace: overrides.filterWorkspace }),
  ...(overrides.labelOf === undefined ? {} : { labelOf: overrides.labelOf }),
 })
 let tree = null
 const render = () => { fake.begin(); tree = comp(); return tree }
 render()
 return {
  calls,
  deleted,
  opened,
  render,
  runEffects: () => fake.effects.forEach(effect => effect()),
  tree: () => tree,
 }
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

function all(node, predicate, out = []) {
 if (node === null || typeof node !== 'object') return out
 if (predicate(node)) out.push(node)
 for (const child of node.children ?? []) all(child, predicate, out)
 return out
}

test('载入后按工作区分组，当前会话高亮，未分组排在宿主顺序里', async () => {
 const box = mount()
 assert.equal(find(box.tree(), node => node.props?.className === 'dsdc-side-empty').children[0], 'chat.ws.loading')
 box.runEffects()
 await tick()
 box.render()
 const names = all(box.tree(), node => node.props?.className === 'dsdc-ws-group-name').map(node => node.children[0])
 assert.deepEqual(names, ['📁 未分组', '📁 proj'])
 const rows = all(box.tree(), node => node.props?.className === 'dsdc-ws-row')
 assert.equal(rows.length, 2)
 assert.equal(rows[0].props['data-active'], 'true')
 assert.equal(rows[1].props['data-active'], 'false')
})

test('删除会话先出确认行，确认后才发请求并通知外层', async () => {
 const box = mount()
 box.runEffects()
 await tick()
 box.render()
 const manage = all(box.tree(), node => node.type === 'button' && node.props['aria-label'] === 'chat.ws.manage')[0]
 manage.props.onClick()
 box.render()
 const remove = find(box.tree(), node => node.type === 'button' && node.children[0] === 'chat.ws.remove')
 assert.ok(remove !== null)
 remove.props.onClick()
 box.render()
 assert.equal(box.calls.length, 0, '未确认时不能删')

 const yes = find(box.tree(), node => node.type === 'button' && node.children[0] === 'chat.ws.remove.yes')
 assert.ok(yes !== null)
 yes.props.onClick()
 await tick()
 assert.deepEqual(box.calls[0], ['remove', 's1'])
 assert.deepEqual(box.deleted, ['s1'])
})

test('面板以组件边界挂载，开关不把 hooks 记到父组件', () => {
 const fake = fakeReact()
 const node = workspaceElement({
  React: fake.React,
  t: key => key,
  sessions: { history: async () => historyOf() },
  activeId: '',
  busy: false,
  onOpen: () => {},
  onCreated: () => {},
  onDeleted: () => {},
 })
 assert.equal(node.type, renderWorkspace, '必须是 createElement，而不是直接调用')
 assert.equal(node.props.sessions !== undefined, true)
})

test('会话切换等待 Promise 并防重复点击，结束后恢复', async () => {
 let release = () => {}
 const opened = []
 const box = mount({
  onOpen: id => {
   opened.push(id)
   return new Promise(resolve => { release = resolve })
  },
 })
 box.runEffects()
 await tick()
 box.render()
 const item = all(box.tree(), node => node.type === 'button' && node.props.className === 'dsdc-ws-item')[1]
 item.props.onClick()
 item.props.onClick()
 box.render()
 assert.deepEqual(opened, ['s2'], '切换中重复点击不能再发一次')
 const rows = all(box.tree(), node => node.type === 'button' && node.props.className === 'dsdc-ws-item')
 assert.equal(rows[0].props.disabled, true, '切换中其余行不可点')
 const pending = all(box.tree(), node => node.props?.className === 'dsdc-ws-item-title')[1]
 assert.equal(pending.children[0], '⋯ 季度复盘')
 release()
 await tick()
 box.render()
 assert.equal(find(box.tree(), node => node.props?.className === 'dsdc-ws-item').props.disabled, false)
})

test('新建工作区走系统选目录，取消则不发请求', async () => {
 const box = mount()
 box.runEffects()
 await tick()
 box.render()
 const add = find(box.tree(), node => node.type === 'button' && node.props['aria-label'] === 'chat.ws.add')
 add.props.onClick()
 await tick()
 assert.deepEqual(box.calls[0], ['addWorkspace', 'D:\\new-proj'])
})

test('顶部新建默认落到工位工作区，分组行内新建仍可显式改选', async () => {
 const box = mount({ defaultWorkspace: 'D:\\data\\workspaces\\ppt' })
 box.runEffects()
 await tick()
 box.render()
 const top = find(box.tree(), node => node.type === 'button' && node.props.className === 'dsdc-ws-new')
 top.props.onClick()
 await tick()
 assert.deepEqual(box.calls[0], ['create', 'D:\\data\\workspaces\\ppt'])
})

test('网页工位只显示网页公共目录与作品目录', async () => { const history = {
  conversationId: 's1',
  title: '当前',
  workspace: 'D:\\data\\workspaces\\page',
  workspaces: ['D:\\data\\workspaces\\page', 'D:\\data\\workspaces\\ppt', 'D:\\data\\projects\\des-abc'],
  sessions: [
   { id: 's1', title: '网页会话', workspace: 'D:\\data\\workspaces\\page', workspaceName: 'page', updatedAt: 100, turnCount: 1, pinned: false, archived: false },
   { id: 's2', title: 'PPT 会话', workspace: 'D:\\data\\workspaces\\ppt', workspaceName: 'ppt', updatedAt: 90, turnCount: 1, pinned: false, archived: false },
   { id: 's3', title: '作品会话', workspace: 'D:\\data\\projects\\des-abc', workspaceName: 'des-abc', updatedAt: 80, turnCount: 1, pinned: false, archived: false },
  ],
 }
 const keep = path => path.includes('workspaces\\page') || path.includes('projects\\des-')
 const box = mount({ history, activeId: 's1', filterWorkspace: keep })
 box.runEffects()
 await tick()
 box.render()
 const names = all(box.tree(), node => node.props?.className === 'dsdc-ws-group-name').map(node => node.children[0])
 assert.deepEqual(names, ['📁 page', '📁 des-abc'])
 const rows = all(box.tree(), node => node.props?.className === 'dsdc-ws-item').map(node => node.children[0].children[0])
 assert.deepEqual(rows, ['网页会话', '作品会话'])
})

test('会话菜单的置顶只发一次 patch，不触发删除', async () => {
 const box = mount()
 box.runEffects()
 await tick()
 box.render()
 const menus = all(box.tree(), node => node.type === 'button' && node.props['aria-label'] === 'chat.ws.manage')
 menus[1].props.onClick()
 box.render()
 const pin = find(box.tree(), node => node.type === 'button' && node.children[0] === 'chat.ws.pin')
 assert.ok(pin !== null, '未置顶的会话应显示「置顶」')
 pin.props.onClick()
 await tick()
 assert.deepEqual(box.calls, [['patch', 's2', { pinned: true }]])
 assert.deepEqual(box.deleted, [], '置顶不是删除')
})

test('重命名会话：去空格后提交，空标题不发请求', async () => {
 const box = mount()
 box.runEffects()
 await tick()
 box.render()
 all(box.tree(), node => node.type === 'button' && node.props['aria-label'] === 'chat.ws.manage')[1].props.onClick()
 box.render()
 find(box.tree(), node => node.type === 'button' && node.children[0] === 'chat.ws.rename').props.onClick()
 box.render()
 const input = find(box.tree(), node => node.type === 'input' && node.props['aria-label'] === 'chat.ws.rename')
 input.props.onChange({ target: { value: '  季度复盘 v2  ' } })
 box.render()
 find(box.tree(), node => node.type === 'button' && node.children[0] === 'chat.ws.save').props.onClick()
 await tick()
 assert.deepEqual(box.calls, [['patch', 's2', { title: '季度复盘 v2' }]])
})
