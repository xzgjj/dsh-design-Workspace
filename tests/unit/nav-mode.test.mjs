/**
 * 侧栏两态：页面决定导航形态（首页 / 作品展开，五个工位收成图标轨）。
 *
 * 这条判据是"打开插件是首页、进工位就腾出 148px"的唯一来源，纯函数直接锁死。
 * 新增页面若忘了归组，`PAGE_IDS` 全覆盖断言会红，不会悄悄多出一个占 204px 的项。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { findPage, navMode, PAGES, PAGE_IDS } from '../../lib/nav.js'

const EXPANDED = ['home', 'works']
const RAIL = ['ppt', 'page', 'card', 'text', 'canvas']

test('首页与作品保持完整侧栏', () => {
  for (const id of EXPANDED) {
    assert.equal(navMode(findPage(id)), 'expanded', `${id} 不应收起`)
  }
})

test('五个工位收成图标轨', () => {
  for (const id of RAIL) {
    assert.equal(navMode(findPage(id)), 'rail', `${id} 应收起`)
  }
})

test('形态只看分组：主区展开、工位收起', () => {
  for (const page of PAGES) {
    const expected = page.group === 'station' ? 'rail' : 'expanded'
    assert.equal(navMode(page), expected, `${page.id} 的形态与 group 不一致`)
  }
})

test('PAGE_IDS 全部被两套清单覆盖，且互斥', () => {
  const covered = new Set([...EXPANDED, ...RAIL])
  for (const id of PAGE_IDS) {
    assert.ok(covered.has(id), `${id} 未归入任何一种形态`)
  }
  assert.equal(covered.size, PAGE_IDS.length, '两套清单存在重复或多余项')
  for (const id of EXPANDED) assert.ok(!RAIL.includes(id), `${id} 同时出现在两套清单`)
})

test('未知页面回落到首页，形态为展开', () => {
  const fallback = findPage('nope')
  assert.equal(fallback.id, 'home')
  assert.equal(navMode(fallback), 'expanded')
})
