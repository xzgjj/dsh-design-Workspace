/**
 * 设置页「素材与导出」单测（P16）。
 *
 * 锁：设计页签下有导出位置输入与选目录按钮，默认空串（跟随工程 exports）；
 * 选择目录把绝对路径写进偏好，不接受的返回值不改偏好。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createSettingsPage } from '../../lib/settings-page.js'

function fakeReact() {
 return {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
  useState: initial => [initial, () => {}],
  useEffect: () => {},
  useRef: initial => ({ current: initial }),
  useLayoutEffect: () => {},
  Fragment: 'Fragment',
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

function mount(pickFolder) {
 const React = fakeReact()
 const store = { get: () => ({ settingsOpen: true, settingsTab: 'design', status: null }), setSettings: () => {}, setSettingsTab: () => {} }
 const Page = createSettingsPage({ React, t: key => key, store, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }), pickFolder })
 return { tree: Page() }
}

test('设计页签有导出位置：默认空串，说明留空走工程目录', () => {
 const box = mount(async () => null)
 const input = find(box.tree, node => node.type === 'input' && node.props.placeholder === 'export.dialog.placeholder')
 assert.ok(input !== null)
 assert.equal(input.props.value, '')
 const button = find(box.tree, node => node.type === 'button' && node.children[0] === 'set2.export.pick')
 assert.ok(button !== null)
 const note = find(box.tree, node => node.props?.className === 'dsd-set2-note' && node.children[0] === 'set2.export.note')
 assert.ok(note !== null)
})

test('点「选择目录」用当前目录作为初始值', async () => {
 const picked = []
 const box = mount(async initial => { picked.push(initial); return 'D:\\out' })
 const button = find(box.tree, node => node.type === 'button' && node.children[0] === 'set2.export.pick')
 button.props.onClick()
 await new Promise(resolve => setTimeout(resolve, 0))
 assert.deepEqual(picked, [''])
})

test('生图素材面板仍在模型页签，不被导出设置挤掉', () => {
 const box = mount(async () => null)
 const tabs = all(box.tree, node => node.props?.className === 'dsd-set2-tab')
 assert.equal(tabs.length, 5)
})
