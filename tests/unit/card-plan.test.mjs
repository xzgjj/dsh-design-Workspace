/**
 * 卡片计划层（P22）：归一化只降级、不抛。
 *
 * 锁住四条边界：缺字段补默认、未知枚举回安全值、超长截断留 warning、
 * 缺封面自动补一张；这些决定"模型乱给参数时界面还能不能打开"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { CARD_PRESETS, CARD_THEMES, normalizeCardPlan, planToCards } from '../../lib/card-plan.js'

test('空输入：3:4 + 墨黑经典 + 一张封面兜底', () => {
  const { plan, warnings } = normalizeCardPlan(undefined)
  assert.equal(plan.aspect, '3:4')
  assert.equal(plan.theme, 'ink-classic')
  assert.equal(plan.title, '未命名卡片组')
  assert.equal(plan.cards.length, 1)
  assert.equal(plan.cards[0].layout, 'cover')
  assert.ok(warnings.length > 0)
})

test('未知画幅/主题/版式回落并各留一条 warning', () => {
  const { plan, warnings } = normalizeCardPlan({
    aspect: '16:9', theme: 'neon', title: '标题',
    cards: [{ layout: 'poster', title: 'A', body: 'x' }],
  })
  assert.equal(plan.aspect, '3:4')
  assert.equal(plan.theme, 'ink-classic')
  const point = plan.cards.find(item => item.layout === 'point')
  assert.ok(point !== undefined, '未知版式应回落为观点')
  assert.equal(point.title, 'A')
  assert.ok(warnings.some(line => line.includes('画幅')))
  assert.ok(warnings.some(line => line.includes('主题')))
  assert.ok(warnings.some(line => line.includes('版式')))
})

test('超过 12 张截断；缺封面在开头补一张', () => {
  const cards = Array.from({ length: 14 }, (_, index) => ({ layout: 'point', title: `观点 ${index}`, body: 'b' }))
  const { plan, warnings } = normalizeCardPlan({ title: '组', cards })
  assert.equal(plan.cards.filter(item => item.layout === 'cover').length, 1)
  assert.equal(plan.cards[0].layout, 'cover')
  assert.ok(plan.cards.length <= 12)
  assert.ok(warnings.some(line => line.includes('最多')))
})

test('标题与正文超长截断，并保留首段语义', () => {
  const { plan, warnings } = normalizeCardPlan({
    title: 't'.repeat(100),
    cards: [{ layout: 'cover', title: 'T'.repeat(100), body: 'B'.repeat(400), footnote: 'f'.repeat(80) }],
  })
  assert.equal(plan.cards[0].title.length, 40)
  assert.equal(plan.cards[0].body.length, 120)
  assert.equal(plan.cards[0].footnote.length, 40)
  assert.ok(warnings.length >= 3)
})

test('空卡片被跳过；保留合法项与自定义 id', () => {
  const { plan, warnings } = normalizeCardPlan({
    title: '组',
    cards: [{ layout: 'cover', title: '', body: '' }, { id: 'x9', layout: 'quote', title: '出处', body: '一句话' }],
  })
  assert.equal(plan.cards.length, 2)
  assert.equal(plan.cards[1].id, 'x9')
  assert.ok(warnings.some(line => line.includes('跳过')))
})

test('planToCards 折回载荷形状：ready + layout + theme', () => {
  const { plan } = normalizeCardPlan({ aspect: '1:1', theme: 'ikb', title: '组', cards: [{ layout: 'end', title: '完', body: '' }] })
  const set = planToCards(plan, 'g7')
  assert.equal(set.aspect, '1:1')
  assert.equal(set.theme, 'ikb')
  assert.equal(set.groupId, 'g7')
  assert.equal(set.cards.some(item => item.layout === 'end' && item.status === 'ready'), true)
  assert.equal(set.cards[0].layout, 'cover')
  assert.equal(CARD_PRESETS['1:1'].width, 1080)
  assert.equal(CARD_THEMES['ikb'].accent, '#002fa7')
})
