/**
 * 视觉检查：规则命中、计数与"有 error 即不通过"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { reviewDeck } from '../../lib/host/index.js'

function deckWith(slides) {
  return { title: '稿', language: 'zh', theme: 'swiss', slides }
}

test('空稿是必须修的问题', () => {
  const result = reviewDeck(deckWith([]))
  assert.equal(result.ok, false)
  assert.equal(result.counts.error, 1)
  assert.equal(result.issues[0].code, 'EMPTY_DECK')
})

test('正常页只报备注缺失这类提示，不影响通过', () => {
  const result = reviewDeck(deckWith([{ id: 's1', layout: 'bullets', title: '结论先行', items: [{ text: '要点' }], notes: '讲 30 秒' }]))
  assert.equal(result.ok, true)
  assert.equal(result.counts.error, 0)
  assert.equal(result.issues.length, 0)
})

test('标题空、要点空、要点过多按级别报出', () => {
  const result = reviewDeck(deckWith([
    { id: 's1', layout: 'bullets', title: '  ', items: [{ text: '' }, { text: '一' }, { text: '二' }, { text: '三' }, { text: '四' }, { text: '五' }, { text: '六' }, { text: '七' }] },
  ]))
  const codes = result.issues.map(item => item.code)
  assert.ok(codes.includes('EMPTY_TITLE'))
  assert.ok(codes.includes('EMPTY_ITEM'))
  assert.ok(codes.includes('TOO_MANY_ITEMS'))
  assert.equal(result.ok, false)
  assert.match(result.summary, /个必须修/)
})

test('图表缺类别是 error，长度不齐也拦下', () => {
  const result = reviewDeck(deckWith([{ id: 's1', layout: 'chart', title: '数据', chart: { series: [{ name: 'A', values: [1, 2] }] } }]))
  const codes = result.issues.map(item => item.code)
  assert.ok(codes.includes('CHART_NO_CATEGORIES'))
  assert.equal(result.ok, false)
})

test('图表长度不齐与超量序列：一个 error 一个 warn', () => {
  const result = reviewDeck(deckWith([{
    id: 's1', layout: 'chart', title: '数据',
    chart: { categories: ['A', 'B'], series: [{ name: 'x', values: [1, 2, 3] }, { name: 'y', values: [1, 2] }] },
  }]))
  const codes = result.issues.map(item => item.code)
  assert.ok(codes.includes('CHART_LENGTH_MISMATCH'))
  assert.equal(result.counts.error >= 1, true)
})

test('问题带页号与页 id，界面能直接跳页', () => {
  const result = reviewDeck(deckWith([{ id: 's1', layout: 'bullets', title: '好' }, { id: 's2', layout: 'bullets', title: '' }]))
  const issue = result.issues.find(item => item.code === 'EMPTY_TITLE')
  assert.equal(issue.slideId, 's2')
  assert.equal(issue.slideNo, 2)
})
