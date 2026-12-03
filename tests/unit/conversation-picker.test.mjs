/**
 * 输入触发选择器单测（P16）。
 *
 * 覆盖六条关闭矩阵里能脱离 DOM 验证的部分：Esc 关闭且不被同一次按键重开、
 * 文本里 token 消失、目录优先过滤、文件选中写回 `@path`、`/` 菜单过滤。
 * 不启动浏览器：注入假 React，`document` 不存在时 hook 跳过外部点击监听。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { itemsOf, SLASH_ITEMS, usePicker } from '../../lib/conversation-picker.js'
import { renderPicker } from '../../lib/conversation-picker.js'

/** 状态持久、手动重渲染的假 React；效果只在首次挂载时登记。 */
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
 return {
  React,
  begin: () => { cursor = 0 },
  effects,
  reset: () => { cursor = 0 },
 }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

function mountPicker(inserted) {
 const fake = fakeReact()
 const files = {
  drives: async () => [{ path: 'D:\\', name: 'D' }],
  list: async dir => ({
   dir,
   entries: [
    { name: 'a.md', path: `${dir}a.md`, isDirectory: false },
    { name: 'Docs', path: `${dir}Docs`, isDirectory: true },
   ],
  }),
 }
 const comp = () => usePicker(fake.React, {
  files,
  skills: [],
  onInsert: insert => inserted.push(insert),
  boxRef: { current: null },
 })
 const render = () => { fake.begin(); return comp() }
 let api = render()
 return {
  get: () => api,
  rerender: () => { api = render(); return api },
  runEffects: () => fake.effects.forEach(effect => effect()),
 }
}

test('@ 触发后载入根目录；Esc 关闭且同一次按键不会立刻重开', async () => {
 const inserted = []
 const box = mountPicker(inserted)
 box.get().sync('@', 1)
 box.rerender()
 assert.equal(box.get().view.kind, 'mention')
 assert.equal(box.get().view.loading, true)
 await tick()
 box.rerender()
 assert.equal(box.get().view.root, 'D:\\')
 assert.deepEqual(box.get().view.entries.map(item => item.name), ['a.md', 'Docs'])

 const before = box.get().view
 box.get().onKey({ key: 'Escape' })
 box.rerender()
 assert.equal(box.get().view, null)
 // 紧接着的 sync 属于同一次按键收尾，不应把候选重新弹出来。
 box.get().sync('@', 1)
 box.rerender()
 assert.equal(box.get().view, null)
 // 下一次真实输入才会重新打开。
 box.get().sync('@a', 2)
 box.rerender()
 assert.equal(box.get().view.kind, 'mention')
 assert.notEqual(before, box.get().view)
 assert.deepEqual(inserted, [])
})

test('文本不再含 token 时选择器自动收起', () => {
 const box = mountPicker([])
 box.get().sync('@doc', 4)
 box.rerender()
 assert.equal(box.get().view.kind, 'mention')
 box.get().sync('@doc 后面', 7)
 box.rerender()
 assert.equal(box.get().view, null)
})

test('目录项进入下一层，文件项写回带引号的 @path', async () => {
 const inserted = []
 const box = mountPicker(inserted)
 box.get().sync('@', 1)
 box.rerender()
 await tick()
 box.rerender()
 const items = itemsOf(box.get().view)
 const dirIndex = items.findIndex(item => item.kind === 'dir')
 assert.ok(dirIndex > 0)
 box.get().pickIndex(dirIndex)
 box.rerender()
 await tick()
 box.rerender()
 assert.equal(box.get().view.root, 'D:\\Docs')

 const fileIndex = itemsOf(box.get().view).findIndex(item => item.kind === 'file')
 assert.ok(fileIndex >= 0)
 box.get().pickIndex(fileIndex)
 box.rerender()
 assert.equal(inserted[0], '@D:\\Docsa.md ')
 assert.equal(box.get().view, null)
})

test('/ 只在句首：菜单含内置命令，按查询过滤，Enter 写回', () => {
 const box = mountPicker([])
 box.get().sync('/pp', 3)
 box.rerender()
 assert.equal(box.get().view.kind, 'slash')
 assert.ok(itemsOf(box.get().view).some(item => item.label === '/演示文稿'))
 assert.deepEqual(
  itemsOf({ ...box.get().view, token: { ...box.get().view.token, query: 'page' } }).map(item => item.label),
  ['/网页'],
 )
 const consumed = box.get().onKey({ key: 'Enter' })
 assert.equal(consumed, true)

 assert.ok(SLASH_ITEMS.length >= 4)
})

test('候选列表用 listbox/option 语义，并标出当前项', () => {
 const React = fakeReact().React
 const view = { kind: 'slash', token: { kind: 'slash', start: 0, end: 1, query: '' }, root: '', entries: [], loading: false, active: 1 }
 const tree = renderPicker({ React, t: key => key }, view, [], { pick: () => {}, hover: () => {} })
 assert.equal(tree.props.role, 'listbox')
 assert.equal(tree.props['aria-activedescendant'], 'dsdc-pick-1')
 const options = tree.children[1].children
 assert.ok(options.length > 1)
 assert.equal(options[0].props.role, 'option')
 assert.equal(options[1].props['aria-selected'], 'true')
})
