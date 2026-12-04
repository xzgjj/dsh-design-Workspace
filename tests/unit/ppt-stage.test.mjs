/**
 * P27-7 缩比公式：高度封顶后宽度回缩、最小可排版尺寸与外层滚动判定。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { MIN_LAYOUT, ratioOf, stageBox, stageMaxWidthExpr, STAGE_HEIGHT_CAP_VH } from '../../lib/host/index.js'

test('画幅解析：冒号两侧容错，非法回落到 16:9', () => {
  assert.equal(ratioOf('16:9'), 16 / 9)
  assert.equal(ratioOf(' 4 : 5 '), 0.8)
  assert.equal(ratioOf('16/9'), 16 / 9)
  assert.equal(ratioOf(''), 16 / 9)
  assert.equal(ratioOf('0:9'), 16 / 9)
  assert.equal(ratioOf('abc'), 16 / 9)
})

test('宽屏且高度够：铺满宽度，不出滚动条', () => {
  const box = stageBox(1440, '16:9', 2000)
  assert.equal(box.width, 1440, '容器够宽就铺满')
  assert.equal(box.height, Math.round(1440 / (16 / 9)))
  assert.equal(box.scroll, false)
})

test('高度封顶时按比例回缩宽度，而不是压扁 16:9', () => {
  const box = stageBox(1440, '16:9', 900)
  assert.equal(box.height, Math.floor((900 * STAGE_HEIGHT_CAP_VH) / 100))
  assert.equal(box.width, Math.round(box.height * (16 / 9)))
  assert.ok(box.width < 1440, '必须比容器窄，否则 16:9 被压扁')
  assert.equal(box.scroll, false)
})

test('窄屏：保持 1080 宽，只标记外层滚动', () => {
  const box = stageBox(900, '16:9', 2000)
  assert.equal(box.width, MIN_LAYOUT.width, '不低于最小可排版宽度')
  assert.equal(box.scroll, true)
  assert.equal(stageBox(1000, '16:9', 3000).scroll, true)
})

test('竖版画幅同样按封顶回缩', () => {
  const box = stageBox(1440, '4:5', 900)
  assert.equal(box.height, Math.floor((900 * STAGE_HEIGHT_CAP_VH) / 100))
  assert.equal(box.width, Math.round(box.height * 0.8))
})

test('CSS 封顶宽度与公式同源，避免样式和单测各算一套', () => {
  assert.equal(stageMaxWidthExpr('16:9'), `calc(${STAGE_HEIGHT_CAP_VH}vh * 1.7778)`)
  assert.equal(stageMaxWidthExpr('4:5'), `calc(${STAGE_HEIGHT_CAP_VH}vh * 0.8000)`)
  const box = stageBox(4000, '16:9', 900)
  assert.equal(box.width, Math.round(box.height * (16 / 9)))
})

