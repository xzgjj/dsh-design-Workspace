/**
 * 设置弹窗交互单测（P13-3）。
 *
 * 只锁"退出路径"：遮罩空白处可关、× 可关、Esc 注册到 window（捕获阶段）。
 * 不渲染真实 React，也不启动浏览器；用注入的假 React 拿元素树。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createSettingsPage } from '../../lib/settings-page.js'

function fakeReact(effects) {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: initial => [initial, () => {}],
    useEffect: effect => { effects.push(effect) },
    useRef: initial => ({ current: initial }),
    useLayoutEffect: () => {},
    Fragment: 'Fragment',
  }
}

function mount() {
  const effects = []
  const calls = []
  const React = fakeReact(effects)
  const store = {
    get: () => ({ settingsOpen: true, status: null }),
    setSettings: value => calls.push(['settings', value]),
  }
  const Page = createSettingsPage({ React, t: key => key, store, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }) })
  const tree = Page()
  return { tree, store, effects, calls }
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

test('弹窗骨架：遮罩 + dialog + 右上角关闭按钮，单页分组滚动', () => {
  const { tree } = mount()
  assert.equal(tree.props.className, 'dsd-set2-mask')
  const dialog = tree.children[0]
  assert.equal(dialog.props.className, 'dsd-set2')
  assert.equal(dialog.props.role, 'dialog')
  assert.equal(dialog.props['aria-modal'], 'true')
  const close = find(tree, node => node.type === 'button' && node.props.className?.includes('dsd-set2-close'))
  assert.ok(close !== null)
  assert.equal(close.children[0], '×')
  // 单页分组：内容区独立滚动，底部还有一个明确的「完成」出口；不再有左栏页签。
  assert.ok(find(tree, node => node.props?.className === 'dsd-set2-body') !== null)
  assert.ok(find(tree, node => node.props?.className === 'dsd-set2-foot') !== null)
  assert.equal(find(tree, node => node.props?.className === 'dsd-set2-tabs'), null)
  assert.ok(find(tree, node => node.props?.className === 'dsd-set2-section') !== null)
})

test('底部「完成」按钮同样能关闭弹窗', () => {
  const { tree, calls } = mount()
  const foot = find(tree, node => node.props?.className === 'dsd-set2-foot')
  const done = find(foot, node => node.type === 'button')
  done.props.onClick()
  assert.deepEqual(calls, [['settings', false]])
})

test('点击遮罩空白处关闭；点弹窗内部不关闭', () => {
  const { tree, calls } = mount()
  const inner = { tag: 'dialog' }
  tree.props.onPointerDown({ target: inner, currentTarget: tree })
  assert.deepEqual(calls, [])
  tree.props.onPointerDown({ target: tree, currentTarget: tree })
  assert.deepEqual(calls, [['settings', false]])
})

test('× 关闭；Esc 在捕获阶段注册并在关闭时移除', () => {
  const { tree, effects, calls } = mount()
  const close = find(tree, node => node.type === 'button' && node.props.className?.includes('dsd-set2-close'))
  close.props.onClick()
  assert.deepEqual(calls, [['settings', false]])

  const listeners = []
  const fakeWindow = {
    addEventListener: (name, fn, capture) => listeners.push({ name, fn, capture }),
    removeEventListener: (name, fn) => {
      const index = listeners.findIndex(item => item.fn === fn)
      if (index >= 0) listeners.splice(index, 1)
    },
  }
  const fakeDocument = { activeElement: { focus: () => calls.push(['focus-restore']) } }
  globalThis.window = fakeWindow
  globalThis.document = fakeDocument
  try {
    // 最后一个 effect 是弹窗生命周期；前面那个是数据探测。
    const cleanup = effects.at(-1)()
    assert.equal(listeners[0].name, 'keydown')
    assert.equal(listeners[0].capture, true)
    listeners[0].fn({ key: 'Escape', stopPropagation: () => calls.push(['stop']) })
    assert.deepEqual(calls.at(-2), ['stop'])
    assert.deepEqual(calls.at(-1), ['settings', false])
    cleanup()
    assert.equal(listeners.length, 0, '卸载时必须移除 Esc 监听')
    assert.deepEqual(calls.at(-1), ['focus-restore'])
  } finally {
    delete globalThis.window
    delete globalThis.document
  }
})
