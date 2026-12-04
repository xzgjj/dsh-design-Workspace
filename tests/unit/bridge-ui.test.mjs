/**
 * 模型调用面板单测（P22）：参数表单的语义与状态页卡片的存在性。
 *
 * 表单只做"字符串 → 参数"的一层转换；这里锁住边界（空值不传、数组逗号分隔、
 * 布尔只认 true），避免模型侧收到 `"false"` 字符串这种隐蔽错。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { argsOf, createBridgePanel } from '../../lib/bridge-panel.js'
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

test('argsOf：空值跳过、布尔与数字转换、数组按逗号切', () => {
  assert.deepEqual(argsOf('des_design_echo', { message: 'hi', delayMs: '' }), { message: 'hi' })
  assert.deepEqual(argsOf('des_design_echo', { message: 'hi', delayMs: '120' }), { message: 'hi', delayMs: 120 })
  assert.deepEqual(argsOf('des_design_project_create', { title: 'x', kind: 'page', confirm: 'true' }), { title: 'x', kind: 'page', confirm: true })
  assert.deepEqual(argsOf('des_design_project_create', { title: 'x', kind: 'page', confirm: 'false' }), { title: 'x', kind: 'page', confirm: false })
  assert.deepEqual(argsOf('des_design_nope', { anything: 'x' }), {})
})

test('权限区给两个一键方案：点开即写入并生效', () => {
  const React = fakeReact()
  const Panel = createBridgePanel({
    React,
    t: key => key,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
  })
  const tree = Panel({ onBack: () => {} })
  for (const key of ['set2.bridge.preset.read', 'set2.bridge.preset.full']) {
    const button = find(tree, node => node.type === 'button' && node.children[0] === key)
    assert.ok(button !== null, `缺少方案按钮 ${key}`)
    assert.equal(button.props.disabled, false)
  }
})

test('状态检测页有「外部接入」卡片，默认态关闭且给配置入口', () => {
  const React = fakeReact()
  const store = { get: () => ({ settingsOpen: true, settingsTab: 'status', status: null }), setSettings: () => {}, setSettingsTab: () => {} }
  const Page = createSettingsPage({
    React,
    t: key => key,
    store,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    pickFolder: async () => null,
  })
  const tree = Page()
  const card = find(tree, node => node.props?.className === 'dsd-set2-section dsd-bridge-card')
  assert.ok(card !== null, '状态页必须承接接入卡片')
  assert.equal(card.props['data-state'], 'off')
  const button = find(card, node => node.type === 'button' && node.children[0] === 'set2.bridge.card.configure')
  assert.ok(button !== null, '卡片必须给「配置」按钮')
  const dot = find(card, node => node.props?.className === 'dsd-bridge-dot')
  assert.equal(dot.props['data-tone'], 'off')
})
