/**
 * 画面双击改字：字段定位与 op 生成。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { matchPick, pickOp } from '../../lib/host/index.js'

const slide = {
  id: 's1',
  layout: 'bullets',
  title: '为什么要接',
  kicker: 'P27',
  takeaway: '同一份 deck',
  subtitle: '左对话 320',
  source: '内部评审',
  notes: '讲慢一点',
  items: [{ text: '引擎只认 deck.json' }, { text: '改动可核对' }],
}

test('标题与引导词按结构优先命中', () => {
  assert.equal(matchPick(slide, '为什么要接')?.field, 'title')
  assert.equal(matchPick(slide, 'P27')?.field, 'kicker')
  assert.equal(matchPick(slide, '同一份 deck')?.field, 'takeaway')
})

test('要点按下标命中，副标题与备注也能改', () => {
  assert.deepEqual(matchPick(slide, '改动可核对')?.field, { item: 1 })
  assert.equal(matchPick(slide, '左对话 320')?.field, 'subtitle')
  assert.equal(matchPick(slide, '讲慢一点')?.field, 'notes')
})

test('空白归一后比较：多空格不算另一个字', () => {
  assert.equal(matchPick(slide, '  引擎只认   deck.json ')?.field !== undefined, true)
})

test('画面上没有对应字段时返回 null，不猜', () => {
  assert.equal(matchPick(slide, '页脚 02 / 03'), null)
  assert.equal(matchPick(slide, '   '), null)
})

test('改标题生成一条 update-slide；值与旧值相同则不发请求', () => {
  const match = matchPick(slide, '为什么要接')
  assert.deepEqual(pickOp(match, '为什么必须先接'), { type: 'update-slide', slideId: 's1', patch: { title: '为什么必须先接' } })
  assert.equal(pickOp(match, ' 为什么要接 '), null)
  assert.equal(pickOp(match, '  '), null)
})

test('改要点只替换该条，其它条目原样保留', () => {
  const match = matchPick(slide, '改动可核对')
  assert.ok(match !== null)
  const op = pickOp(match, '改动都有 revision')
  assert.ok(op !== null && op.type === 'update-slide')
  const items = op.patch.items
  assert.equal(items.length, 2)
  assert.equal(items[0].text, '引擎只认 deck.json')
  assert.equal(items[1].text, '改动都有 revision')
})
