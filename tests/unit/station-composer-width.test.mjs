/**
 * 工位输入卡让位（P17）：宽度取容器 80%、贴左、窄屏回 100%。
 *
 * 样式也当契约测：没有这条断言，后续改版很容易把"给浏览器留位"改回去，
 * 而截图验收发现不了"只偏了几像素"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { CONVERSATION_CSS } from '../../lib/conversation-style.js'

function ruleOf(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = CONVERSATION_CSS.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'u'))
  return match?.[1] ?? ''
}

test('工位内联卡按原宽度减 20%（608 = 760 × 0.8）且贴左', () => {
  const rule = ruleOf('.dsdc-inline')
  assert.match(rule, /min\(608px, 80%\)/)
  assert.match(rule, /margin: 0 auto 0 0/)
  assert.match(rule, /transition: width 200ms/)
})

test('没有窄屏改回 100% 的分支：比例让位是唯一规则', () => {
  assert.equal(/\.dsdc-inline \{ width: 100%/.test(CONVERSATION_CSS), false)
})

test('减少动态偏好时不加过渡', () => {
  assert.match(CONVERSATION_CSS, /prefers-reduced-motion: reduce\) \{ \.dsdc-inline \{ transition: none; \} \}/)
})

test('首页输入卡不受影响：仍是 760 居中', () => {
  const welcome = ruleOf('.dsdc-welcome .dsdc-composer')
  assert.match(welcome, /width: min\(760px, 100%\)/)
  const base = ruleOf('.dsdc-composer')
  assert.match(base, /margin: 0 auto/)
})
