/**
 * 计划块解析：标签/围栏都认，坏 JSON 只丢计划不丢正文。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { extractPlanBlock } from '../../lib/host/index.js'

test('<plan> 标签被剥离，正文保持原样', () => {
  const raw = '先给一版方案。\n<plan>{"kind":"ppt","title":"季度复盘","outline":["封面","结论"],"ops":[{"type":"set-title","title":"季度复盘"}]}</plan>'
  const result = extractPlanBlock(raw, 'deepseek-v4')
  assert.equal(result.text, '先给一版方案。')
  assert.equal(result.plan.kind, 'ppt')
  assert.equal(result.plan.title, '季度复盘')
  assert.equal(result.plan.model, 'deepseek-v4')
  assert.deepEqual(result.plan.ops, [{ type: 'set-title', title: '季度复盘' }])
})

test('```plan 围栏也认', () => {
  const raw = '正文\n```plan\n{"kind":"page","title":"落地页","outline":["首屏","卖点"]}\n```'
  const result = extractPlanBlock(raw)
  assert.equal(result.text, '正文')
  assert.equal(result.plan.kind, 'page')
})

test('kind 非法落 ppt，outline 空 ⇒ 无计划', () => {
  assert.equal(extractPlanBlock('<plan>{"kind":"nope","title":"x","outline":["a"]}</plan>').plan.kind, 'ppt')
  assert.equal(extractPlanBlock('<plan>{"kind":"ppt","title":"x","outline":[]}</plan>').plan, null)
})

test('坏 JSON 不抛，正文可读', () => {
  const result = extractPlanBlock('结论\n<plan>{kind:ppt}</plan>')
  assert.equal(result.text, '结论')
  assert.equal(result.plan, null)
})

test('没有标签时正文原样返回（只 trim）', () => {
  assert.deepEqual(extractPlanBlock('  就一句话  '), { text: '就一句话', plan: null })
})
