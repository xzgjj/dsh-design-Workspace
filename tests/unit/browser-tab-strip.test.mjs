/**
 * P26-2 页签条渲染：验证“标题按钮 + 独立关闭 + 末尾新增”三段结构与点击端口。
 *
 * 用假 createElement 拿元素树，不启动 DOM；真实样式与布局由 CDP 验收。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { renderBrowserTabs } from '../../lib/browser-tab-strip.js'

const h = (type, props, ...children) => ({ type, props: props ?? {}, children })
const t = key => key
const tab = (id, title, url = '/a') => ({ id, request: { projectId: 'p', page: 'page.html', title, url }, manual: '' })

function walk(node, visit) {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

function find(node, className) {
  let found = null
  walk(node, item => {
    if (found === null && item.props?.className === className) found = item
  })
  return found
}

test('页签条：每个页签有标题与独立关闭按钮，避免按钮嵌套', () => {
  const tree = renderBrowserTabs({
    h, t,
    tabs: [tab('1', '页面一'), tab('2', '页面二')],
    activeId: '2',
    onPick: () => {},
    onClose: () => {},
    onNew: () => {},
  })
  const tabs = []
  walk(tree, node => {
    if (node.props?.className === 'dsd-browser-tab') tabs.push(node)
  })
  assert.equal(tabs.length, 2)
  assert.equal(tabs[1].props['data-active'], 'true')
  for (const item of tabs) {
    assert.equal(item.children.length, 2)
    assert.equal(item.children[0].props.className, 'dsd-browser-tab-pick')
    assert.equal(item.children[1].props.className, 'dsd-browser-tab-close')
  }
  assert.equal(find(tree, 'dsd-browser-tab-new').children[0], '＋')
})

test('页签条：切换、关闭、新增各走自己的端口', () => {
  const calls = []
  const tree = renderBrowserTabs({
    h, t,
    tabs: [tab('1', '页面一'), tab('2', '页面二')],
    activeId: '1',
    onPick: id => calls.push(`pick:${id}`),
    onClose: id => calls.push(`close:${id}`),
    onNew: () => calls.push('new'),
  })
  const pick = find(tree, 'dsd-browser-tab-pick')
  const close = find(tree, 'dsd-browser-tab-close')
  const add = find(tree, 'dsd-browser-tab-new')
  const all = []
  walk(tree, node => { if (node.props?.onClick !== undefined) all.push(node) })
  // 第一页的标题与关闭，第二页的标题与关闭，再加新增。
  all[2].props.onClick()
  all[1].props.onClick()
  add.props.onClick()
  assert.deepEqual(calls, ['pick:2', 'close:1', 'new'])
  assert.equal(pick.props.role, 'tab')
  assert.equal(close.props.title, 'browser.tab.close')
})
