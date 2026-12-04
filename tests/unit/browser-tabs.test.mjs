/**
 * P26-2 浏览器页签模型：打开去重、空白页复用、关闭兜底、标题与手输地址。
 *
 * 这里只测纯对象变换，不启动 React；DOM/HTTP 行为在 `browser-view` 与集成测试里覆盖。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addTab,
  blankTab,
  closeTab,
  openTab,
  requestKey,
  setManual,
  tabTitle,
} from '../../lib/browser-tabs.js'

const request = (url, title = '页面') => ({ projectId: 'p1', page: 'page.html', title, url })

test('空白页：没有 request 也没有地址', () => {
  assert.deepEqual(blankTab('1'), { id: '1', request: null, manual: '' })
})

test('打开页面：同 URL 复用页签并就地刷新，不再堆同页', () => {
  const first = openTab([blankTab('1')], request('/des-design/api/p/p1/page/page.html'), '2')
  assert.equal(first.tabs.length, 1)
  assert.equal(first.activeId, '1')
  assert.equal(first.tabs[0].request.title, '页面')

  const again = openTab(first.tabs, request('/des-design/api/p/p1/page/page.html', '新标题'), '3')
  assert.equal(again.tabs.length, 1)
  assert.equal(again.tabs[0].id, '1')
  assert.equal(again.tabs[0].request.title, '新标题')
})

test('打开页面：已有别的页签时追加，不覆盖正在浏览的页', () => {
  const first = openTab([blankTab('1')], request('/a'), '2')
  const second = openTab(first.tabs, request('/b'), '3')
  assert.equal(second.tabs.length, 2)
  assert.equal(second.activeId, '3')
  assert.equal(second.tabs[0].request.url, '/a')
})

test('新增空白页：唯一空白页不叠加，否则追加并激活', () => {
  const onlyBlank = addTab([blankTab('1')], '2')
  assert.equal(onlyBlank.tabs.length, 1)
  assert.equal(onlyBlank.activeId, '1')

  const first = openTab([blankTab('1')], request('/a'), '2')
  const added = addTab(first.tabs, '3')
  assert.equal(added.tabs.length, 2)
  assert.equal(added.activeId, '3')
  assert.equal(added.tabs[1].request, null)
})

test('关闭页签：关当前落到右边，关最后一页保留一个空白页', () => {
  const opened = openTab([blankTab('1')], request('/a'), '2')
  const two = openTab(opened.tabs, request('/b'), '3')
  const closed = closeTab(two.tabs, '1', '4')
  assert.equal(closed.tabs.length, 1)
  assert.equal(closed.activeId, '3')

  const last = closeTab(closed.tabs, '3', '5')
  assert.equal(last.tabs.length, 1)
  assert.equal(last.activeId, '5')
  assert.equal(last.tabs[0].request, null)
})

test('关闭页签：关后台页不抢当前页签', () => {
  const opened = openTab([blankTab('1')], request('/a'), '2')
  const two = openTab(opened.tabs, request('/b'), '3')
  const background = closeTab(two.tabs, '1', '4', '3')
  assert.equal(background.tabs.length, 1)
  assert.equal(background.activeId, '3')
})

test('标题：手输地址优先，其次页面标题，空白页用传入兜底', () => {
  assert.equal(tabTitle({ id: '1', request: request('/a', '标题'), manual: '' }, '新页面'), '标题')
  assert.equal(tabTitle({ id: '1', request: request('/a', '标题'), manual: 'https://example.com/a' }, '新页面'), 'example.com')
  assert.equal(tabTitle({ id: '1', request: null, manual: 'https://example.com/a' }, '新页面'), 'example.com')
  assert.equal(tabTitle({ id: '1', request: null, manual: '/inside' }, '新页面'), '/inside')
  assert.equal(tabTitle(blankTab('1'), '新页面'), '新页面')
})

test('内联样例去重键用完整 HTML：前 40 字相同也不能误合并', () => {
  const prefix = '<html><head><title>同一开头</title></head><body>'
  const one = { ...request(''), page: 'a.html', html: `${prefix}<p>A</p></body></html>` }
  const two = { ...request(''), page: 'a.html', html: `${prefix}<p>B</p></body></html>` }
  assert.notEqual(requestKey(one), requestKey(two))
  const opened = openTab([blankTab('1')], one, '2')
  const appended = openTab(opened.tabs, two, '3')
  assert.equal(appended.tabs.length, 2)
})

test('手输地址只改目标页签，不污染其他页', () => {
  const opened = openTab([blankTab('1')], request('/a'), '2')
  const tabs = setManual(opened.tabs, '1', 'https://example.com')
  assert.equal(tabs[0].manual, 'https://example.com')
  assert.equal(tabs[0].request.url, '/a')
})
