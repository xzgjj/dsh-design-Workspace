/**
 * 画布样式与文案拆分后的守门测试（P30-4）。
 *
 * 背景：`theme-core.ts` 423 行、`locale-zh/en.ts` 各 556 行，都超过 400 行门限，
 * 且超限是自己加的代码造成的 —— 按"减代码"而不是"抬基线"解决：把画布那片搬出去。
 * 搬动最容易出的事故有两类，这里逐条钉住：
 * 1. 样式丢了或顺序反了（`.dsd-scroll[data-canvas="true"]` 必须在通用骨架之后，否则覆盖失效）；
 * 2. 文案键少了 / 中英不对齐（英文界面会回落成 key 原文）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { CANVAS_CSS } from '../../lib/canvas-style.js'
import { CANVAS_ZH, CANVAS_EN } from '../../lib/canvas-locale.js'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

test('画布样式迁出后仍含 P30-2 的吃点击兜底与常驻宿主规则', () => {
  assert.match(CANVAS_CSS, /\.dsd-scroll\[data-canvas="true"\] > \.dsd-page-enter \{ pointer-events: none; \}/)
  assert.match(CANVAS_CSS, /\.dsd-scroll\[data-canvas="true"\] \{ position: relative; overflow: hidden; \}/)
  assert.match(CANVAS_CSS, /\.dsd-canvas-stage\[data-visible="false"\] \{ display: none; \}/)
  assert.match(CANVAS_CSS, /\.dsd-canvas-badge\[data-tone="bad"\]/)
})

test('画布样式在最终样式表里排在骨架之后（覆盖顺序不能反）', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const core = source.indexOf('--dsd-bg: #FDFCFB')
  const canvasStage = source.indexOf('.dsd-canvas-stage {')
  const canvasGuard = source.indexOf('.dsd-scroll[data-canvas="true"] > .dsd-page-enter')

  assert.ok(core >= 0, '骨架 token 必须在最终样式里')
  assert.ok(canvasStage > core, '`.dsd-canvas-stage` 必须排在骨架 token 之后')
  assert.ok(canvasGuard > canvasStage, '吃点击兜底必须排在画布布局规则之后')
})

test('画布文案中英键集合一致，且非空', () => {
  const zh = Object.keys(CANVAS_ZH).sort()
  const en = Object.keys(CANVAS_EN).sort()

  assert.deepEqual(zh, en)
  assert.ok(zh.length >= 30, `画布文案应有整片键，实际 ${zh.length} 个`)
  assert.ok(zh.includes('canvas.stalled'), '卡死提示键必须在画布片里')
  for (const key of zh) {
    assert.notEqual(String(CANVAS_ZH[key]).trim(), '', `zh ${key} 为空`)
    assert.notEqual(String(CANVAS_EN[key]).trim(), '', `en ${key} 为空`)
  }
})

test('画布文案键没有残留回主语言包（不得两边各留一份）', async () => {
  const bundle = await readFile(BUNDLE, 'utf8')
  // 定义处（zh / en 各一次）；使用处是 t("canvas.stalled")，不计入。
  const defined = bundle.match(/["']canvas\.stalled["']\s*:/g) ?? []
  assert.equal(defined.length, 2, `canvas.stalled 应只在画布片的中英各定义一次，实际 ${defined.length} 处`)
})
