/**
 * P26 右侧停靠列：偏好解析、打开/收起、宽度步进与标签渲染。
 *
 * `renderDock` / `renderDockRail` 只依赖注入的 `h` 与 `t`，用记录树的对象桩即可
 * 断言"工作区/浏览器标签按工位出现"，不必启动 React。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DOCK_MIN,
  closeDock,
  defaultDock,
  defaultWidthOf,
  displayWidthOf,
  dockKey,
  nudgeWidth,
  openDock,
  parseDock,
  readDock,
  renderDock,
  renderDockRail,
  setWidthOf,
  widthOf,
  writeDock,
} from '../../lib/station-dock.js'

const t = key => key

/** 记录型 createElement：返回可遍历的树，不执行任何渲染。 */
function h(type, props, ...children) {
  return { type, props: props ?? {}, children }
}

function walk(node, visit) {
  if (node === null || node === undefined) return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit)
    return
  }
  if (typeof node !== 'object') return
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

function buttonsOf(tree) {
  const rows = []
  walk(tree, node => {
    if (node.type === 'button') rows.push(node)
  })
  return rows
}

/** 最小 localStorage 桩：读、写、坏值都能构造。 */
function fakeStorage(seed = {}) {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      data.set(key, value)
    },
  }
}

test('偏好键按工位隔离', () => {
  assert.equal(dockKey('page'), 'des-design:dock:page')
  assert.equal(dockKey('text'), 'des-design:dock:text')
})

test('没有偏好时收起、工作区、宽度未测', () => {
  assert.deepEqual(defaultDock(), { open: false, tab: 'workspace', width: 0, workspaceWidth: 0 })
  assert.deepEqual(parseDock(null, true), defaultDock())
  assert.deepEqual(parseDock('', true), defaultDock())
})

test('坏 JSON 与非法字段回落默认，不把坏值带进布局', () => {
  assert.deepEqual(parseDock('{not json', true), defaultDock())
  assert.deepEqual(parseDock('{"open":"yes","tab":"bogus","width":-3}', true), { open: false, tab: 'workspace', width: 0, workspaceWidth: 0 })
  assert.deepEqual(parseDock('{"open":true,"tab":"browser","width":480}', true), { open: false, tab: 'browser', width: 480, workspaceWidth: 0 })
})

test('持久化宽度超出 320–720 时夹回边界，避免旧偏好压坏布局', () => {
  assert.equal(parseDock('{"width":1200}', true).width, 720)
  assert.equal(parseDock('{"width":120}', true).width, 320)
  assert.equal(parseDock('{"width":0}', true).width, 0, '0 表示尚未测量，保留给 CSS 兜底')
})

test('浏览器标签只在网页工位允许；其它工位回落工作区', () => {
  assert.deepEqual(parseDock('{"open":true,"tab":"browser","width":480}', false), { open: false, tab: 'workspace', width: 480, workspaceWidth: 0 })
})

test('读写偏好：读到刚写的那份，退出的偏好也能自愈覆盖', () => {
  const storage = fakeStorage()
  writeDock(storage, 'page', { open: false, tab: 'browser', width: 512, workspaceWidth: 0 })
  assert.deepEqual(readDock(storage, 'page', true), { open: false, tab: 'browser', width: 512, workspaceWidth: 0 })
  assert.deepEqual(readDock(storage, 'card', true), defaultDock())
  storage.setItem(dockKey('page'), '{bad')
  assert.deepEqual(readDock(storage, 'page', true), defaultDock())
  assert.deepEqual(readDock(null, 'page', true), defaultDock())
})

test('打开/收起保留标签与宽度，切标签不重置尺寸', () => {
  const closed = { open: false, tab: 'workspace', width: 500, workspaceWidth: 0 }
  assert.deepEqual(openDock(closed, 'browser'), { open: true, tab: 'browser', width: 500, workspaceWidth: 0 })
  assert.deepEqual(closeDock({ open: true, tab: 'browser', width: 500, workspaceWidth: 0 }), { open: false, tab: 'browser', width: 500, workspaceWidth: 0 })
})

test('工作区与浏览器宽度互相独立；四个工位工作区统一 238px', () => {
  const workspace = { open: true, tab: 'workspace', width: 560, workspaceWidth: 238 }
  const browser = { open: true, tab: 'browser', width: 560, workspaceWidth: 238 }
  assert.equal(defaultWidthOf(workspace, 1295), 238)
  assert.equal(defaultWidthOf(browser, 1295), 570)
  assert.equal(displayWidthOf(workspace), 238)
  assert.equal(displayWidthOf({ ...workspace, workspaceWidth: 0 }), 238, '未测量也先用 238，不回落 44%')
  assert.equal(setWidthOf(workspace, 420).workspaceWidth, 420)
  assert.equal(setWidthOf(workspace, 420).width, 560, '拖工作区不改浏览器宽度')
  assert.equal(setWidthOf(browser, 640).width, 640)
  assert.equal(setWidthOf(browser, 640).workspaceWidth, 238, '拖浏览器不改工作区宽度')
})

test('方向键步进：未测量时按 44% 起算', () => {
  assert.equal(nudgeWidth(0, 16, 1200), 544)
  assert.equal(nudgeWidth(700, 32, 1200), 720)
  assert.equal(nudgeWidth(340, -32, 1200), 320)
  assert.equal(nudgeWidth(500, 16, 600), 0, '总宽不足两列时退化为覆盖模式')
})

test('收起态入口：网页工位两个按钮，其它工位只有工作区', () => {
  const page = renderDockRail({ h, t, allowBrowser: true, allowWorkspace: true, onOpen: () => {} })
  assert.equal(buttonsOf(page).length, 2)
  assert.deepEqual(buttonsOf(page).map(button => button.props['aria-label']), ['dock.workspace', 'dock.browser'])

  const card = renderDockRail({ h, t, allowBrowser: false, allowWorkspace: true, onOpen: () => {} })
  assert.equal(buttonsOf(card).length, 1)
  assert.equal(buttonsOf(card)[0].props['aria-label'], 'dock.workspace')
})

test('无会话的工位不出现工作区入口', () => {
  const rail = renderDockRail({ h, t, allowBrowser: true, allowWorkspace: false, onOpen: () => {} })
  assert.equal(buttonsOf(rail).length, 1)
  assert.equal(buttonsOf(rail)[0].props['aria-label'], 'dock.browser')
})

test('展开列头只写当前列名与收起，不再重复标签按钮', () => {
  const panes = [
    { tab: 'workspace', content: 'WS' },
    { tab: 'browser', content: 'BR' },
  ]
  const dock = renderDock({
    h,
    t,
    active: 'browser',
    allowBrowser: true,
    allowWorkspace: true,
    width: 480,
    panes,
    onTab: () => {},
    onClose: () => {},
    onResizeStart: () => {},
    onNudge: () => {},
  })
  const tabs = buttonsOf(dock).filter(button => button.props.className === 'dsd-dock-tab')
  assert.equal(tabs.length, 0)
  const head = dock.children.find(child => child?.props?.className === 'dsd-dock-head')
  const title = head.children.find(child => child?.props?.className === 'dsd-dock-title')
  assert.equal(title.children[0], 'dock.browser')
  assert.equal(dock.props.style.width, '480px')

  const onlyBrowser = renderDock({
    h,
    t,
    active: 'browser',
    allowBrowser: true,
    allowWorkspace: false,
    width: 0,
    panes,
    onTab: () => {},
    onClose: () => {},
    onResizeStart: () => {},
    onNudge: () => {},
  })
  const rows = buttonsOf(onlyBrowser).filter(button => button.props.className === 'dsd-dock-tab')
  assert.equal(rows.length, 0)
  assert.equal(onlyBrowser.props.style, undefined, '宽度未测时不写死 px，交给 CSS 44% 兜底')
})

test('收起时停靠列仍挂载并标记 data-open=false，浏览器页与批注草稿不丢', () => {
  const dock = renderDock({
    h,
    t,
    active: 'browser',
    open: false,
    allowBrowser: true,
    allowWorkspace: true,
    width: 480,
    panes: [{ tab: 'browser', content: 'BR' }],
    onTab: () => {},
    onClose: () => {},
    onResizeStart: () => {},
    onNudge: () => {},
  })
  assert.equal(dock.props['data-open'], 'false')
  assert.equal(dock.props.style.width, '480px', '收起不改宽度，展开回到原处')
  const panes = dock.children.find(child => child?.props?.className === 'dsd-dock-panes')
  assert.equal(panes.children[0].children[0], 'BR')
})

test('停靠层宽度读不到节点时返回 0，不产生 NaN', () => {
  assert.equal(widthOf(null), 0)
  assert.equal(widthOf({ getBoundingClientRect: () => ({ width: 900 }) }), 900)
})

test('最小宽度常量与模型一致，布局门禁不抄字面量', () => {
  assert.equal(DOCK_MIN, 320)
})
