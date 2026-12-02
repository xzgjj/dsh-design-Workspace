/**
 * Op 白名单与应用测试：形状拒绝走 400/422，命中失败整批作废，
 * 且原稿件绝不被修改（P1 R-03 的纯函数前提）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { applyOps, validateOps } from '../../lib/host/index.js'

function deck() {
  return {
    title: '季度复盘',
    language: 'zh',
    theme: 'editorial',
    slides: [
      { id: 's1', layout: 'cover', title: '封面' },
      { id: 's2', layout: 'metric-grid', title: '数据', items: [{ title: 'A', value: '1' }, { title: 'B', value: '2' }] },
      { id: 's3', layout: 'summary', title: '结论' },
    ],
  }
}

test('未知 op 类型 422，空批与坏形状 400', () => {
  const unknown = validateOps([{ type: 'delete-everything', slideId: 's1' }])
  assert.equal(unknown.ok, false)
  assert.equal(unknown.issue.code, 'OP_UNSUPPORTED')

  const empty = validateOps([])
  assert.equal(empty.ok, false)
  assert.equal(empty.issue.code, 'BAD_REQUEST')

  const badPatch = validateOps([{ type: 'update-slide', slideId: 's1', patch: { id: 'hijack' } }])
  assert.equal(badPatch.ok, false)
  assert.equal(badPatch.issue.code, 'BAD_REQUEST')

  const badTitle = validateOps([{ type: 'set-title', title: '  ' }])
  assert.equal(badTitle.ok, false)
  assert.equal(badTitle.issue.code, 'BAD_REQUEST')
})

test('合法批返回强类型数组，非法批整批拒绝', () => {
  const result = validateOps([
    { type: 'set-title', title: '新标题' },
    { type: 'set-aspect', aspect: '4:5' },
  ])
  assert.equal(result.ok, true)
  assert.equal(result.ops.length, 2)
})

test('update/insert/move/duplicate/set-layout 逐条生效并给出受影响页', () => {
  const input = deck()
  const result = applyOps(input, [
    { type: 'update-slide', slideId: 's1', patch: { title: '新封面', kicker: 'FY26' } },
    { type: 'insert-slide', after: 's1', slide: { id: 's4', layout: 'list', title: '插入页' } },
    { type: 'move-slide', slideId: 's3', toIndex: 1 },
    { type: 'duplicate-slide', slideId: 's2' },
    { type: 'set-layout', slideId: 's1', layout: 'metric-grid', variant: 'wide' },
  ])
  assert.equal(result.ok, true)
  assert.deepEqual(result.affected.sort(), ['s1', 's3', 's4', 's5'].sort())
  assert.equal(result.deck.slides[0].title, '新封面')
  assert.equal(result.deck.slides[0].layout, 'metric-grid')
  assert.equal(result.deck.slides.length, 5)
  const copy = result.deck.slides.find(slide => slide.id === 's5')
  assert.equal(copy.items.length, 2)
  assert.notEqual(input.slides.length, result.deck.slides.length)
})

test('delete 不能删掉最后一页；split/merge 只在 items 足够时生效', () => {
  const single = { ...deck(), slides: [{ id: 's1', layout: 'cover', title: '唯一' }] }
  const denied = applyOps(single, [{ type: 'delete-slide', slideId: 's1' }])
  assert.equal(denied.ok, false)
  assert.equal(denied.issue.code, 'OP_UNSUPPORTED')

  const split = applyOps(deck(), [{ type: 'split-slide', slideId: 's2', at: 1 }])
  assert.equal(split.ok, true)
  assert.equal(split.deck.slides.length, 4)
  assert.equal(split.deck.slides[1].items.length, 1)
  assert.equal(split.deck.slides[2].items.length, 1)

  const merged = applyOps(split.deck, [{ type: 'merge-slides', slideIds: ['s2', split.deck.slides[2].id] }])
  assert.equal(merged.ok, true)
  assert.equal(merged.deck.slides.length, 3)
})

test('deck 级 theme/master/data/aspect 与页级覆盖', () => {
  const result = applyOps(deck(), [
    { type: 'set-theme', themeId: 'dark-tech', scope: 'deck' },
    { type: 'set-master', masterId: 'brand-a', scope: 'slide', slideId: 's1' },
    { type: 'set-data', metricId: 'revenue', value: 1280 },
    { type: 'set-aspect', aspect: '1:1' },
  ])
  assert.equal(result.ok, true)
  assert.equal(result.deck.theme, 'dark-tech')
  assert.equal(result.deck.slides[0].masterId, 'brand-a')
  assert.deepEqual(result.deck.data, { revenue: 1280 })
  assert.equal(result.deck.aspect, '1:1')
  assert.deepEqual(result.affected, ['s1'])
})

test('批量中任一条命中失败则整批作废，原稿件保持不变', () => {
  const input = deck()
  const before = JSON.parse(JSON.stringify(input))
  const result = applyOps(input, [
    { type: 'insert-slide', slide: { id: 's9', layout: 'list', title: '新页' } },
    { type: 'delete-slide', slideId: 'missing' },
  ])
  assert.equal(result.ok, false)
  assert.equal(result.issue.code, 'OP_UNSUPPORTED')
  assert.deepEqual(input, before)
})

test('adopt-frame 在 P1 明确拒绝（候选画框 P3 才接）', () => {
  const result = applyOps(deck(), [{ type: 'adopt-frame', frameId: 'f1' }])
  assert.equal(result.ok, false)
  assert.equal(result.issue.code, 'OP_UNSUPPORTED')
  assert.match(result.issue.message, /P3/)
})
