/**
 * P26 布局门禁：满高滚动、停靠两列、44% 兜底、窄屏退化与批注栏顺序。
 *
 * 这些是"滚动时入口还在原位"的硬约束，改样式很容易顺手改坏，用 bundle 断言守住。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

/** 取某个选择器的第一条规则体。 */
function ruleOf(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|\\n)[ \\t]*${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(source)
  return match?.[1] ?? ''
}

test('工位组页面不滚：滚动交给左列', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const scroll = ruleOf(source, '.dsd-scroll[data-fill="true"]')
  assert.match(scroll, /overflow: hidden/)
  assert.match(scroll, /display: flex/)
  const enter = ruleOf(source, '.dsd-page-enter[data-fill="true"]')
  assert.match(enter, /height: 100%/)
})

test('停靠层是三列网格：正文 | 停靠列 | 48px 固定轨道，轨道不压内容', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const body = ruleOf(source, '.dsd-station[data-dock="true"] .dsd-station-columns')
  assert.match(body, /grid-template-columns: minmax\(0, 1fr\) var\(--dsd-dock-w, 44%\) 48px/)
  const closed = ruleOf(source, '.dsd-station-columns')
  assert.match(closed, /grid-template-columns: minmax\(0, 1fr\) 48px/)
  const dock = ruleOf(source, '.dsd-dock')
  assert.match(dock, /flex-direction: column/)
  assert.match(dock, /border-left/)
  const rail = ruleOf(source, '.dsd-dock-rail')
  assert.match(rail, /width: 48px/)
  assert.doesNotMatch(rail, /position: absolute/, '轨道必须在网格里，不能浮在正文上')
})

test('停靠两列外壳不与正文 textarea 共用类名，卡片/文字正文样式不被网格覆盖', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  assert.match(ruleOf(source, '.dsd-station-columns'), /display: grid/)
  assert.doesNotMatch(ruleOf(source, '.dsd-station-body'), /display: grid/, '旧正文类名只保留 textarea 样式')
  const content = await readFile(new URL('../../src/client/station/content.ts', import.meta.url), 'utf8')
  assert.match(content, /className: 'dsd-station-body'/, '卡片/文字 textarea 仍用原类名')
})

test('收起态停靠列隐藏但保留挂载（data-open=false）', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  assert.match(source, /\.dsd-dock\[data-open="false"\]\s*\{\s*display:\s*none/)
})

test('窄屏先缩比例，再退化为覆盖层，不压坏左列', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  assert.match(source, /@media \(max-width: 980px\)/)
  assert.match(source, /min\(58%, 420px\)/)
  assert.match(source, /@media \(max-width: 720px\)/)
  assert.match(source, /width: min\(88%, 420px\) !important/)
})

test('浏览器三段顺序：工具栏 → 批注栏 → 页面；空白态不挂 iframe', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const chrome = source.indexOf('.dsd-browser-chrome')
  const anno = source.indexOf('.dsd-anno-bar')
  const viewport = source.indexOf('.dsd-browser-viewport')
  const empty = source.indexOf('.dsd-browser-empty')
  assert.ok(chrome >= 0 && anno >= 0 && viewport >= 0 && empty >= 0, '四个样式都要在 bundle 里')
  assert.ok(chrome < anno, '浏览器工具栏在批注栏之前')
  assert.ok(anno < viewport, '批注栏在页面容器之前（上方）')
  assert.match(ruleOf(source, '.dsd-browser'), /height: 100%/)
  assert.match(ruleOf(source, '.dsd-browser-empty'), /place-items: center/)
})

test('批注开关关闭时不显示十字光标，由会话层控制绑定', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  assert.ok(source.includes('dsd-anno-toggle'), '批注开关要出现在 bundle 里')
  const testFile = await readFile(new URL('../../src/client/web/annotation-session.ts', import.meta.url), 'utf8')
  assert.match(testFile, /deps\.enabled/)
  assert.match(testFile, /crosshair/)
  assert.match(testFile, /idsKey, deps\.enabled/)
})


/** 深度遍历 React 元素树，收集 className。 */
function classesOf(node, found = []) {
 if (node === null || node === undefined || typeof node !== 'object') return found
 if (Array.isArray(node)) { node.forEach(item => classesOf(item, found)); return found }
 if (node.props?.className) found.push(String(node.props.className))
 classesOf(node.children ?? node.props?.children, found)
 return found
}

test('P28 网页工程态：工作区与浏览器入口都在，默认不展开工作区，浏览器可收起', async () => {
 const { renderDock, renderDockRail } = await import('../../lib/station-dock.js')
 const h = (tag, props, ...children) => ({ tag, props, children })
 const dock = renderDock({
  h, t: key => key, active: 'browser', open: true,
  allowBrowser: true, allowWorkspace: true, allowClose: true,
  width: 360, panes: [{ tab: 'workspace', content: null }, { tab: 'browser', content: null }],
  onClose: () => {}, onResizeStart: () => {}, onNudge: () => {},
 })
 const names = classesOf(dock)
 assert.ok(names.includes('dsd-dock-close'), '浏览器列必须能收起')
 assert.ok(names.includes('dsd-dock-pane'), '工作区 pane 仍在挂载，默认隐藏')
 const rail = renderDockRail({ h, t: key => key, active: 'browser', allowBrowser: true, allowWorkspace: true, onOpen: () => {} })
 const labels = JSON.stringify(rail)
 assert.ok(labels.includes('dock.workspace'), '工程态右缘保留工作区入口')
 assert.ok(labels.includes('dock.browser'), '右缘保留浏览器')
})

test('P28 网页首页：工作区入口与浏览器入口都在，浏览器也能收起', async () => {
 const { renderDock, renderDockRail } = await import('../../lib/station-dock.js')
 const h = (tag, props, ...children) => ({ tag, props, children })
 const dock = renderDock({
  h, t: key => key, active: 'workspace', open: true,
  allowBrowser: true, allowWorkspace: true, allowClose: true,
  width: 238, panes: [{ tab: 'workspace', content: null }, { tab: 'browser', content: null }],
  onClose: () => {}, onResizeStart: () => {}, onNudge: () => {},
 })
 const names = classesOf(dock)
 assert.ok(names.includes('dsd-dock-close'))
 assert.ok(names.includes('dsd-dock-pane'))
 const rail = renderDockRail({ h, t: key => key, active: 'workspace', allowBrowser: true, allowWorkspace: true, onOpen: () => {} })
 const labels = JSON.stringify(rail)
 assert.ok(labels.includes('dock.workspace'), '网页首页恢复右侧工作区入口')
 assert.ok(labels.includes('dock.browser'), '网页首页同时有浏览器入口')
})
