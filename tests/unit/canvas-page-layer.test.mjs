/**
 * 画布页命中层回归（P30-2，用户报障"点任何按钮都没反应"）。
 *
 * 真因：画布宿主 iframe 在 `.dsd-scroll` 里是 `position:absolute; inset:0`，
 * 而页面层 `.dsd-page-enter` 带进入动画的 transform，会自建层叠上下文并盖在宿主之上；
 * 它内部在画布页是空的，于是所有指针事件都落在这一层空 div 上，iframe 里的
 * 菜单 / 按钮 / 画布全部点不动（iframe 容器内自检命中正常，父文档命中却是这一层）。
 *
 * 锁四件：
 * 1. 画布页不叠页面层；
 * 2. 其他页面照旧叠（不能顺手把别的工位改坏）；
 * 3. CSS 兜底规则仍在（页面上万一有残留层也不会吃点击）；
 * 4. 外壳确实接了这条决策。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import { needsPageLayer } from '../../lib/canvas-layer.js'
import { PAGE_IDS } from '../../lib/nav.js'

const CLIENT = new URL('../../lib/client.js', import.meta.url)
const SHELL = new URL('../../src/client/shell.ts', import.meta.url)

test('画布页不叠页面层', () => {
  assert.equal(needsPageLayer('canvas'), false)
})

test('其余页面照旧叠页面层，不误伤别的工位', () => {
  const others = PAGE_IDS.filter(id => id !== 'canvas')
  assert.ok(others.length >= 6, `页面表应至少 6 个非画布页，实际 ${others.length}`)
  for (const id of others) assert.equal(needsPageLayer(id), true, `${id} 页不该被跳过`)
})

test('画布页的页面层有兜底：即使残留也不吃点击', async () => {
  const source = await readFile(CLIENT, 'utf8')
  assert.match(
    source,
    /\.dsd-scroll\[data-canvas="true"\] > \.dsd-page-enter\s*\{\s*pointer-events:\s*none/,
    '画布页残留页面层必须 pointer-events:none',
  )
})

test('外壳按决策渲染页面层，不是硬编码跳过', async () => {
  const shell = await readFile(SHELL, 'utf8')
  assert.match(shell, /needsPageLayer\(page\.id\)/, '外壳必须调用 needsPageLayer 决定是否叠页面层')
})
