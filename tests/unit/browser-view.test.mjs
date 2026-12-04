/**
 * P26 浏览器组件装配：空白态不挂 iframe，有页面时按"工具栏 → 批注栏 → 页面"排。
 *
 * 用记录型 React 桩（hooks 只保存初值、不执行副作用），只断言元素树与端口。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createBrowserView } from '../../lib/browser-view.js'
import { pageUrlOf } from '../../lib/browser-model.js'

const t = key => key

function reactStub() {
  const effects = []
  return {
    effects,
    createElement(type, props, ...children) {
      return { type, props: props ?? {}, children }
    },
    useState(initial) {
      return [initial, () => {}]
    },
    useEffect(effect) {
      effects.push(effect)
    },
    useRef(initial) {
      return { current: initial }
    },
    useLayoutEffect() {},
    Fragment: 'fragment',
  }
}

function find(node, className) {
  if (node === null || node === undefined) return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, className)
      if (hit !== null) return hit
    }
    return null
  }
  if (typeof node !== 'object') return null
  if (node.props?.className === className) return node
  for (const child of node.children ?? []) {
    const hit = find(child, className)
    if (hit !== null) return hit
  }
  return null
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node !== 'object') return String(node)
  return textOf(node.children)
}

const deps = {
  React: reactStub(),
  t,
  fetchImpl: async () => {
    throw new Error('unit test never fetches')
  },
}

test('空白态：只有提示，不创建 iframe', () => {
  const View = createBrowserView(deps)
  const tree = View({ request: null, visible: true, zoom: 1, refreshToken: 0, onZoom: () => {} })

  const empty = find(tree, 'dsd-browser-empty')
  assert.notEqual(empty, null)
  assert.equal(textOf(empty), 'browser.address.placeholder')
  assert.equal(find(tree, 'dsd-browser-viewport'), null, '空白态不挂页面容器')
  assert.equal(find(tree, 'dsd-browser-frame'), null)
})

test('有页面时：工具栏在前、批注栏居中、页面在后，iframe 指到工程页', () => {
  const View = createBrowserView(deps)
  const request = {
    projectId: 'des-1',
    page: 'page.html',
    title: '首页',
    url: pageUrlOf('des-1', 'page.html'),
  }
  const tree = View({ request, visible: true, zoom: 1, refreshToken: 0, onZoom: () => {} })

  const chrome = find(tree, 'dsd-browser-chrome')
  const anno = find(tree, 'dsd-anno-bar')
  const body = find(tree, 'dsd-browser-viewport')
  assert.notEqual(chrome, null)
  assert.notEqual(anno, null)
  assert.notEqual(body, null)
  assert.ok(tree.children.indexOf(chrome) < tree.children.indexOf(anno), '批注栏必须在浏览器工具栏之后')
  assert.ok(tree.children.indexOf(anno) < tree.children.indexOf(body), '批注栏必须在页面之前（上方）')

  const frame = find(tree, 'dsd-browser-frame')
  assert.match(frame.props.src, /\/des-design\/api\/projects\/des-1\/page\/page\.html\?dsd=/)
})

test('没有发送端口时不显示“发送给助手”，避免点了才报错', () => {
  const View = createBrowserView(deps)
  const request = { projectId: 'des-1', page: 'page.html', title: '首页', url: pageUrlOf('des-1', 'page.html') }
  const tree = View({ request, visible: true, zoom: 1, refreshToken: 0, onZoom: () => {} })
  assert.equal(find(tree, 'dsd-anno-send'), null)
})

test('批注开关默认关闭：打开前模式按钮禁用', () => {
  const View = createBrowserView(deps)
  const request = { projectId: 'des-1', page: 'page.html', title: '首页', url: pageUrlOf('des-1', 'page.html') }
  const tree = View({ request, visible: true, zoom: 1, refreshToken: 0, onZoom: () => {} })
  const toggle = find(tree, 'dsd-anno-toggle')
  assert.equal(toggle.props['aria-pressed'], 'false')
  const modes = tree.children.find(child => child?.props?.className === 'dsd-anno-bar')?.children ?? []
  const modeGroup = modes.find(child => child?.props?.className === 'dsd-anno-modes')
  assert.equal(modeGroup.children.every(button => button.props.disabled === true), true)
})
