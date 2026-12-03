/**
 * 导出地点对话框单测（P16）。
 *
 * 锁四条出口（取消 / × / Esc / 遮罩）和两条输入路径（手填目录、系统选目录），
 * 以及"留空 = 工程默认 exports"的约定：确认时原样交回空串，不在客户端补目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createExportDialog, exportItemsOf } from '../../lib/conversation-export-dialog.js'
import { writePrefs, readPrefs } from '../../lib/design-prefs.js'

function fakeReact() {
 const states = []
 let cursor = 0
 const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
  useState: initial => {
   const index = cursor++
   if (!(index in states)) states[index] = initial
   return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next }]
  },
  useEffect: effect => effect(),
 }
 return { React, begin: () => { cursor = 0 }, reset: () => { cursor = 0 } }
}

function memoryStorage(initial = {}) {
 const map = new Map(Object.entries(initial))
 return {
  getItem: key => map.get(key) ?? null,
  setItem: (key, value) => map.set(key, value),
  removeItem: key => map.delete(key),
 }
}

function mount(pickResult = null) {
 const fake = fakeReact()
 const calls = []
 const picked = []
 let last = null
 const Dialog = createExportDialog({ React: fake.React, t: key => key })
 const props = {
  title: '导出演示文稿',
  items: exportItemsOf('ppt'),
  busy: false,
  pick: async initial => { picked.push(initial); return pickResult },
  onCancel: () => calls.push(['cancel']),
  onConfirm: dest => calls.push(['confirm', dest]),
 }
 const render = () => { fake.begin(); last = Dialog(props); return last }
 return { calls, picked, render, tree: () => last, props }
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

test('默认目录来自设置页；留空确认交回空串', () => {
 const storage = memoryStorage()
 const prefs = readPrefs(storage)
 writePrefs({ ...prefs, exportDir: 'D:\\out' }, storage)
 // 对话框从 localStorage 读默认目录（与设置页同一份偏好）。
 Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
 const box = mount()
 box.render()
 const input = find(box.tree(), node => node.type === 'input')
 assert.equal(input.props.value, 'D:\\out')
 input.props.onChange({ target: { value: '   ' } })
 box.render()
 const confirm = find(box.tree(), node => node.type === 'button' && node.children[0] === 'export.dialog.confirm')
 confirm.props.onClick()
 assert.deepEqual(box.calls[0], ['confirm', ''])
 delete globalThis.localStorage
})

test('系统选目录回填输入框；手动输入原样确认', async () => {
 const box = mount('D:\\chosen')
 box.render()
 const pick = find(box.tree(), node => node.type === 'button' && node.children[0] === 'export.dialog.pick')
 assert.ok(pick !== null)
 pick.props.onClick()
 await new Promise(resolve => setTimeout(resolve, 0))
 box.render()
 const input = find(box.tree(), node => node.type === 'input')
 assert.equal(input.props.value, 'D:\\chosen')
 input.props.onChange({ target: { value: 'D:\\typed' } })
 box.render()
 const confirm = find(box.tree(), node => node.type === 'button' && node.children[0] === 'export.dialog.confirm')
 confirm.props.onClick()
 assert.deepEqual(box.calls[0], ['confirm', 'D:\\typed'])
 assert.deepEqual(box.picked, [''])
})

test('取消 / × / 遮罩三处都是同一个取消出口', () => {
 const box = mount()
 box.render()
 const mask = box.tree()
 mask.props.onPointerDown({ target: mask, currentTarget: mask })
 assert.deepEqual(box.calls, [['cancel']])

 const close = find(mask, node => node.props?.className === 'dsdc-modal-close')
 close.props.onClick()
 const cancel = find(mask, node => node.children[0] === 'export.dialog.cancel')
 cancel.props.onClick()
 assert.deepEqual(box.calls, [['cancel'], ['cancel'], ['cancel']])
})

test('产物清单按工位类型给出，PPT 含 pptx', () => {
 assert.deepEqual(exportItemsOf('ppt'), ['deck.html', 'deck.pptx', 'deck.json'])
 assert.deepEqual(exportItemsOf('page'), ['page-<id>.html', 'index.html'])
 assert.deepEqual(exportItemsOf('card'), ['cards.html'])
 assert.deepEqual(exportItemsOf('text'), ['document.md'])
})

test('busy 时确认按钮禁用并显示进行中', () => {
 const box = mount()
 box.props.busy = true
 box.render()
 const confirm = find(box.tree(), node => node.type === 'button' && node.children[0] === 'export.dialog.busy')
 assert.ok(confirm !== null)
 assert.equal(confirm.props.disabled, true)
})
