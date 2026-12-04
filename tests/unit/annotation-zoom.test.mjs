/**
 * P26 批注几何与缩放：同一个文档落点，在任意缩放下都换算到同一归一化坐标。
 *
 * 这是"缩放后批注不漂移"的核心断言；`contextAt` 的命中点也要跟着除回 zoom。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { contextAt, framePointOf, toNormalized } from '../../lib/web-preview-tab.js'

/** 假 iframe：文档 1600×1200，视口 800×600，左上角 (10,20)，滚动 (100,50)。 */
function fakeFrame() {
  const hits = []
  const doc = {
    documentElement: { scrollWidth: 1600, scrollHeight: 1200 },
    elementFromPoint(x, y) {
      hits.push({ x, y })
      return { tagName: 'P', id: '', className: '', textContent: '正文' }
    },
  }
  return {
    hits,
    frame: {
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 800, height: 600 }),
      contentWindow: { scrollX: 100, scrollY: 50 },
      contentDocument: doc,
    },
  }
}

test('iframe 内事件坐标先换回父窗口，再加 frame 原点', () => {
  const { frame } = fakeFrame()
  // iframe 视口内的 (200,250)，缩放 125%：父窗口位移是 250/312.5。
  assert.deepEqual(framePointOf(frame, 200, 250, 1.25), { x: 10 + 250, y: 20 + 312.5 })
  assert.deepEqual(framePointOf(frame, 200, 250, 1), { x: 210, y: 270 })
  // 非法缩放按 1 处理，避免坐标被 0 吞掉。
  assert.deepEqual(framePointOf(frame, 200, 250, 0), { x: 210, y: 270 })
})

test('不缩放：父窗口坐标先减去 iframe 原点，再加滚动', () => {
  const { frame } = fakeFrame()
  assert.deepEqual(toNormalized(frame, 210, 270), { x: 300 / 1600, y: 300 / 1200 })
})

test('缩放 125%：点击位移要先除回未缩放尺寸，落点不漂移', () => {
  const { frame } = fakeFrame()
  // 文档内同一处：视口内 (200,250) + 滚动 (100,50) = (300,300)。
  const point = toNormalized(frame, 10 + 200 * 1.25, 20 + 250 * 1.25, 1.25)
  assert.equal(point.x, 300 / 1600)
  assert.equal(point.y, 300 / 1200)
})

test('缩放 80%：同样落回同一处', () => {
  const { frame } = fakeFrame()
  const point = toNormalized(frame, 10 + 200 * 0.8, 20 + 250 * 0.8, 0.8)
  assert.equal(point.x, 300 / 1600)
  assert.equal(point.y, 300 / 1200)
})

test('非法缩放（0/负数）按 1 处理，不产生 Infinity', () => {
  const { frame } = fakeFrame()
  assert.deepEqual(toNormalized(frame, 210, 270, 0), toNormalized(frame, 210, 270, 1))
  assert.deepEqual(toNormalized(frame, 210, 270, -2), toNormalized(frame, 210, 270, 1))
})

test('越过文档边界时夹到 0..1，不出现负坐标或 >1', () => {
  const { frame } = fakeFrame()
  assert.deepEqual(toNormalized(frame, -500, -500), { x: 0, y: 0 })
  assert.deepEqual(toNormalized(frame, 5000, 5000), { x: 1, y: 1 })
})

test('contextAt 用同一缩放因子命中文档元素', () => {
  const { frame, hits } = fakeFrame()
  const found = contextAt(frame, 10 + 250 * 1.25, 20 + 250 * 1.25, 1.25)
  assert.deepEqual(hits[0], { x: 250, y: 250 })
  assert.equal(found.selector, 'p')
  assert.equal(found.text, '正文')
})

test('外部页拿不到 contentDocument 时返回空上下文，不抛错', () => {
  const frame = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }), contentDocument: null }
  assert.deepEqual(contextAt(frame, 0, 0), {})
})
