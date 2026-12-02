/**
 * 三工位载荷：形状、类型一致性、上限与空载荷工厂。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { emptyPayload, validateStationPayload } from '../../lib/host/index.js'

test('空载荷可直接通过校验', () => {
 for (const kind of ['page', 'card', 'text']) {
  const payload = emptyPayload(kind, '标题')
  const result = validateStationPayload(kind, payload)
  assert.equal(result.ok, true, `${kind} 空载荷应合法`)
 }
})

test('载荷 kind 与工程类型必须一致', () => {
 const result = validateStationPayload('page', emptyPayload('card', 'x'))
 assert.equal(result.ok, false)
 assert.match(result.issue.message, /不一致/)
})

test('卡片正文超 120 字被拒', () => {
 const payload = emptyPayload('card', 'x')
 if (payload.kind !== 'card') throw new Error('kind')
 payload.cards.cards[0].body = '字'.repeat(121)
 const result = validateStationPayload('card', payload)
 assert.equal(result.ok, false)
 assert.match(result.issue.message, /120/)
})

test('文字原文超 20000 字被拒', () => {
 const payload = emptyPayload('text', 'x')
 if (payload.kind !== 'text') throw new Error('kind')
 payload.text.source = 'a'.repeat(20_001)
 const result = validateStationPayload('text', payload)
 assert.equal(result.ok, false)
 assert.match(result.issue.message, /20000/)
})

test('卡片画幅只支持三种', () => {
 const payload = emptyPayload('card', 'x')
 if (payload.kind !== 'card') throw new Error('kind')
 payload.cards.aspect = '16:9'
 const result = validateStationPayload('card', { ...payload, cards: { ...payload.cards, aspect: '16:9' } })
 assert.equal(result.ok, false)
})
