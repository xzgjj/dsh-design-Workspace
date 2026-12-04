/**
 * 计划归一：模型松 JSON → 稿件；只校验结构，不复制引擎的版式表。
 *
 * 断言重点：坏页丢弃但好页成稿、页数上限截断、页 id 去重、字段裁剪、
 * 未知版式透传（引擎报错而不是本仓库假装认识）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeDeckPlan, PLAN_MAX_SLIDES } from '../../lib/host/index.js'

test('合法计划归一成稿件：默认值、页序与字段裁剪', () => {
  const result = normalizeDeckPlan({
    title: '  季度复盘  ',
    slides: [
      { id: 'cover', layout: 'cover', kicker: 'Q3', title: '季度复盘', subtitle: '2026 财年' },
      { title: '结论', bullets: ['  收入 +18%  ', '', '毛利率 62%'] },
    ],
  })
  assert.equal(result.ok, true)
  assert.equal(result.deck.title, '季度复盘')
  assert.equal(result.deck.theme, 'default')
  assert.deepEqual(result.deck.slides.map(slide => slide.id), ['cover', 's2'])
  assert.equal(result.deck.slides[0]?.layout, 'cover')
  assert.equal(result.deck.slides[0]?.subtitle, '2026 财年')
  assert.deepEqual(result.deck.slides[1]?.bullets, ['收入 +18%', '毛利率 62%'])
  assert.deepEqual(result.issues, [])
})

test('缺标题的页被丢弃并记一条 issue，好页照常成稿', () => {
  const result = normalizeDeckPlan({ title: 't', slides: [{ layout: 'bullets' }, { title: '唯一好页' }] })
  assert.equal(result.ok, false)
  assert.equal(result.deck.slides.length, 1)
  assert.equal(result.deck.slides[0]?.title, '唯一好页')
  assert.equal(result.issues[0]?.path, 'slides[0]')
  assert.match(result.issues[0]?.message ?? '', /title/)
})

test('非对象输入与空页都失败，但返回可展示的空稿而不是抛错', () => {
  const bad = normalizeDeckPlan('not-a-plan')
  assert.equal(bad.ok, false)
  assert.equal(bad.deck.slides.length, 0)
  assert.equal(bad.issues[0]?.message, '计划不是对象')
  const empty = normalizeDeckPlan({ title: '空', slides: [] })
  assert.equal(empty.ok, false)
  assert.equal(empty.issues[0]?.message, '没有页')
})

test('页数超上限截断，并保留一条可读提醒', () => {
  const slides = Array.from({ length: PLAN_MAX_SLIDES + 3 }, (_, index) => ({ title: `页 ${index + 1}` }))
  const result = normalizeDeckPlan({ title: '长稿', slides })
  assert.equal(result.deck.slides.length, PLAN_MAX_SLIDES)
  assert.ok(result.issues.some(issue => issue.message.includes('已截断')))
  assert.equal(normalizeDeckPlan({ slides }, { maxSlides: 2 }).deck.slides.length, 2)
})

test('页 id 撞车时加后缀，首面保留原 id', () => {
  const result = normalizeDeckPlan({ slides: [{ id: 'x', title: 'a' }, { id: 'x', title: 'b' }, { id: 'x', title: 'c' }] })
  assert.deepEqual(result.deck.slides.map(slide => slide.id), ['x', 'x-2', 'x-3'])
})

test('未知版式原样透传，交给引擎报错', () => {
  const result = normalizeDeckPlan({ slides: [{ title: '页', layout: 'made-up-layout' }] })
  assert.equal(result.deck.slides[0]?.layout, 'made-up-layout')
})

test('items 只收有标题的条目，字符串条目折成 title', () => {
  const result = normalizeDeckPlan({ slides: [{ title: '页', items: ['甲', { title: '乙', detail: '  说明  ' }, { detail: '无标题' }] }] })
  assert.deepEqual(result.deck.slides[0]?.items, [{ title: '甲' }, { title: '乙', detail: '说明' }])
})

test('图表/图片版式缺槽位时降级为要点页并留提醒，整稿仍可成', () => {
  const result = normalizeDeckPlan({
    slides: [
      { layout: 'chart', title: '缺图表的图页' },
      { layout: 'image', title: '缺图的图页' },
      { layout: 'chart', title: '有图表', chart: { kind: 'column', categories: ['a', 'b'], series: [{ name: 'n', values: [1, 2] }] } },
    ],
  })
  assert.equal(result.ok, true)
  assert.equal(result.deck.slides[0]?.layout, 'bullets')
  assert.equal(result.deck.slides[1]?.layout, 'bullets')
  assert.equal(result.deck.slides[2]?.layout, 'chart')
  assert.equal(result.issues.length, 2)
  assert.match(result.issues[0]?.message ?? '', /降为 bullets/)
})

test('chart 半截（系列与类别不等长）同样降级，且不把 chart 带到要点页', () => {
  const result = normalizeDeckPlan({ slides: [{ layout: 'chart', title: '坏图表', chart: { categories: ['a', 'b'], series: [{ values: [1] }] } }] })
  assert.equal(result.deck.slides[0]?.layout, 'bullets')
  assert.equal(result.deck.slides[0]?.chart, undefined)
  assert.match(result.issues[0]?.message ?? '', /缺可用 chart/)
})
