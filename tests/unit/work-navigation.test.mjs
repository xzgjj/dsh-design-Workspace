/**
 * 作品 → 工作区的导航不变量（P26）。
 *
 * 作品库、最近作品、抽屉、新建回跳都只走 `openWork`；这里锁住两件事：
 * 先选中再切页（否则跨类保护会误清），以及手动切到别类工位时清掉旧选择。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { openWork, projectIdOfWorkspace, selectionAfterPage } from '../../lib/open-work.js'
import { PAGES, showsStationStart } from '../../lib/nav.js'

test('打开作品：先选中再切到它的工位', () => {
  const calls = []
  const store = {
    setSelectedProject: id => calls.push(`select:${id}`),
    setPage: page => calls.push(`page:${page}`),
  }
  openWork(store, { id: 'des-1', kind: 'page' })
  assert.deepEqual(calls, ['select:des-1', 'page:page'])
})

test('切到别类工位清掉旧作品，同类与主区保留', () => {
  const works = [{ id: 'p', kind: 'page' }, { id: 'd', kind: 'ppt' }, { id: 't', kind: 'text' }]
  assert.equal(selectionAfterPage('page', 'p', works), 'p')
  assert.equal(selectionAfterPage('works', 'p', works), 'p')
  assert.equal(selectionAfterPage('ppt', 'p', works), null)
  assert.equal(selectionAfterPage('ppt', 'd', works), 'd')
  assert.equal(selectionAfterPage('home', null, works), null)
})

test('未知作品不因切页被静默清空', () => {
  assert.equal(selectionAfterPage('ppt', 'ghost', []), 'ghost')
})

test('P28 网页工位不保留“开始/模板”页签', () => {
  const page = PAGES.find(item => item.id === 'page')
  assert.ok(page, '网页工位必须存在')
  assert.deepEqual(page.tabs, [], '网页只留对话，不显示开始/模板页签')
})

test('P28 网页空选择不进占位页，旧 templates 偏好也回到对话开始页', () => {
  assert.equal(showsStationStart('page', null, 'templates'), true)
  assert.equal(showsStationStart('page', null, undefined), true)
  assert.equal(showsStationStart('page', null, 'files'), true)
  assert.equal(showsStationStart('page', 'des-1', 'templates'), false)
  assert.equal(showsStationStart('ppt', null, 'templates'), false)
  assert.equal(showsStationStart('ppt', null, 'start'), true)
})

test('工作区目录解析出作品 id；公共工位目录回网页首页', () => {
 assert.equal(projectIdOfWorkspace('C:\\Users\\u\\.dsh\\des-design\\projects\\des-3da7fb2a'), 'des-3da7fb2a')
 assert.equal(projectIdOfWorkspace('C:/Users/u/.dsh/des-design/projects/des-3da7fb2a/'), 'des-3da7fb2a')
 assert.equal(projectIdOfWorkspace('C:\\Users\\u\\.dsh\\des-design\\workspaces\\page'), null)
 assert.equal(projectIdOfWorkspace(''), null)
})
