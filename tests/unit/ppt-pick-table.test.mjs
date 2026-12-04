/**
 * 字段表驱动的行为回归（P32-S4）。
 *
 * 重构 `matchPick`/`pickOp` 后，命中优先级与 patch 映射由表决定，
 * 这里把"顺序"和"每个整字段都映射对"钉成测试。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { matchPick, pickOp } from '../../lib/host/index.js'

function slideOf(extra) {
  return { id: 's1', layout: 'bullets', title: '标题', items: [], ...extra }
}

test('同字多处命中时按结构优先级取第一个', () => {
  const slide = slideOf({ title: '重复', notes: '重复' })
  assert.equal(matchPick(slide, '重复').field, 'title')

  const withItem = slideOf({ takeaway: '重复', items: [{ text: '重复' }] })
  assert.equal(matchPick(withItem, '重复').field, 'takeaway')

  const tail = slideOf({ subtitle: '重复', source: '重复' })
  assert.equal(matchPick(tail, '重复').field, 'subtitle')
})

test('每个整字段都能生成对应 patch，值先归一再比较', () => {
  const cases = [
    { key: 'title', field: 'title' },
    { key: 'kicker', field: 'kicker' },
    { key: 'takeaway', field: 'takeaway' },
    { key: 'subtitle', field: 'subtitle' },
    { key: 'source', field: 'source' },
    { key: 'notes', field: 'notes' },
  ]
  for (const { key, field } of cases) {
    const match = matchPick(slideOf({ [key]: '旧值' }), '旧值')
    assert.equal(match.field, field, `${field} 未命中`)
    const op = pickOp(match, '  新   值 ')
    assert.deepEqual(op, { type: 'update-slide', slideId: 's1', patch: { [key]: '新 值' } }, `${field} patch 不对`)
  }
})

test('要点字段仍按 item 下标生成 items 数组', () => {
  const slide = slideOf({ items: [{ text: '甲' }, { text: '乙' }] })
  const match = matchPick(slide, '乙')
  assert.deepEqual(match.field, { item: 1 })
  const op = pickOp(match, '丙')
  assert.deepEqual(op.patch.items, [{ text: '甲' }, { text: '丙' }])
})
