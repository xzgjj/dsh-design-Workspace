/**
 * 候选画框：数量 2–4、排除当前版式、id 唯一、TTL 24h。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { buildFrames } from '../../lib/host/index.js'

const SLIDE = { id: 's1', layout: 'content', title: '现状' }

test('默认给 3 个且不与当前版式重复', () => {
  const frames = buildFrames(SLIDE)
  assert.equal(frames.length, 3)
  assert.ok(frames.every(frame => frame.layout !== 'content'))
  assert.deepEqual([...new Set(frames.map(frame => frame.id))].length, 3)
  assert.ok(frames.every(frame => frame.slideId === 's1'))
})

test('limit 收敛到 2–4，且受可选版式数量限制', () => {
  assert.equal(buildFrames(SLIDE, 1).length, 2)
  assert.equal(buildFrames(SLIDE, 9).length, 4)
})

test('TTL 是 24 小时', () => {
  const frame = buildFrames(SLIDE)[0]
  assert.equal(frame.expiresAt - frame.createdAt, 24 * 60 * 60 * 1000)
})
