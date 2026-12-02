/**
 * 动效决策单测：时长、键盘折减、减少动效、FLIP 与交错的上限/降级分支。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const HOST = new URL('../../lib/host/index.js', import.meta.url)

test('场景时长按桌面口径，键盘触发 ×0.75', async () => {
  const { resolveMotion } = await import(HOST.href)
  assert.equal(resolveMotion('page').duration, 360)
  assert.equal(resolveMotion('panel').duration, 280)
  assert.equal(resolveMotion('pill').duration, 280)
  assert.equal(resolveMotion('screen').duration, 180)
  assert.equal(resolveMotion('nudge').duration, 150)
  assert.equal(resolveMotion('page', { keyboard: true }).duration, 270)
  assert.equal(resolveMotion('pill', { keyboard: true }).duration, 210)
  assert.equal(resolveMotion('page').easing, 'cubic-bezier(.32,.72,0,1)')
  assert.equal(resolveMotion('screen').fadeInFrom, 0.5)
})

test('未知场景按 fade 降级，不抛错', async () => {
  const { resolveMotion } = await import(HOST.href)
  const plan = resolveMotion('not-a-kind')
  assert.equal(plan.duration, 150)
  assert.equal(plan.allowTransform, true)
})

test('减少动效：150ms、禁止位移缩放、窗口归零', async () => {
  const { resolveMotion } = await import(HOST.href)
  const plan = resolveMotion('page', { reduced: true })
  assert.deepEqual(plan, { duration: 150, easing: 'ease-out', fadeOutUntil: 0, fadeInFrom: 0, allowTransform: false })
})

test('FLIP：相同矩形归零，缩放取首末宽度比', async () => {
  const { flipDelta } = await import(HOST.href)
  assert.deepEqual(flipDelta({ x: 10, y: 20, width: 100, height: 50 }, { x: 10, y: 20, width: 100, height: 50 }), {
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
  })
  const delta = flipDelta({ x: 10, y: 20, width: 100, height: 50 }, { x: 60, y: 80, width: 200, height: 100 })
  assert.equal(delta.x, -50)
  assert.equal(delta.y, -60)
  assert.equal(delta.scaleX, 0.5)
  assert.equal(delta.scaleY, 0.5)
  assert.deepEqual(flipDelta({ x: 0, y: 0, width: 0, height: 0 }, { x: 5, y: 5, width: 0, height: 0 }), {
    x: -5,
    y: -5,
    scaleX: 1,
    scaleY: 1,
  })
})

test('交错延迟：cap 内线性，超出或无效应返回 0', async () => {
  const { staggerDelay } = await import(HOST.href)
  assert.equal(staggerDelay(0), 0)
  assert.equal(staggerDelay(3), 90)
  assert.equal(staggerDelay(7), 210)
  assert.equal(staggerDelay(8), 0)
  assert.equal(staggerDelay(-1), 0)
  assert.equal(staggerDelay(Number.NaN), 0)
})
