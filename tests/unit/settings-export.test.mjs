/**
 * 设置首页「项目与导出」单测（P21）。
 *
 * 锁：第一个页签只有项目保存位置与导出设置，不再重复模型；
 * 目录输入默认空串、可手填、可选目录、可恢复默认；模型仍在独立页签。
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

function mount(pickFolder, tab = 'general') {
 const React = fakeReact()
 const store = { get: () => ({ settingsOpen: true, settingsTab: tab, status: null }), setSettings: () => {}, setSettingsTab: () => {} }
 const Page = createSettingsPage({ React, t: key => key, store, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }), pickFolder })
 return { tree: Page() }
}

test('设置首页有项目保存位置：默认空串，说明只影响新工程', () => {
 const box = mount(async () => null)
 const root = find(box.tree, node => node.type === 'input' && node.props.placeholder === 'set2.project.root.placeholder')
 assert.ok(root !== null)
 assert.equal(root.props.defaultValue, '')
 const note = find(box.tree, node => node.props?.className === 'dsd-set2-note' && node.children[0] === 'set2.project.note')
 assert.ok(note !== null)
})

test('设置首页有导出设置：默认目录空串，说明留空走工程 exports', () => {
 const box = mount(async () => null)
 const input = find(box.tree, node => node.type === 'input' && node.props.placeholder === 'set2.export.dir.placeholder')
 assert.ok(input !== null)
 assert.equal(input.props.defaultValue, '')
 const note = find(box.tree, node => node.props?.className === 'dsd-set2-note' && node.children[0] === 'set2.export.dir.note')
 assert.ok(note !== null)
})

test('点「选择目录」用当前目录作为初始值', async () => {
 const picked = []
 const box = mount(async initial => { picked.push(initial); return 'D:\\out' })
 const button = find(box.tree, node => node.type === 'button' && node.children[0] === 'set2.path.pick')
 assert.ok(button !== null)
 button.props.onClick()
 await new Promise(resolve => setTimeout(resolve, 0))
 assert.deepEqual(picked, [''])
})

test('导出设置不再放在设计页签；模型仍独占模型页签', () => {
 const design = mount(async () => null, 'design').tree
 assert.equal(find(design, node => node.children[0] === 'set2.export.title'), null)
 const model = mount(async () => null, 'model').tree
 assert.ok(find(model, node => node.children[0] === 'set2.image.title') !== null)
})

test('首页只留项目与导出：外部接入卡片移到状态检测页', () => {
 const isBridge = node => node.props?.className === 'dsd-set2-section dsd-bridge-card'
 assert.equal(find(mount(async () => null, 'general').tree, isBridge), null)
 assert.ok(find(mount(async () => null, 'status').tree, isBridge) !== null)
})
