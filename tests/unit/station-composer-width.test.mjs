/**
 * 工位输入卡让位（P17）：宽度取容器 80%、贴左、窄屏回 100%。
 *
 * 样式也当契约测：没有这条断言，后续改版很容易把"给浏览器留位"改回去，
 * 而截图验收发现不了"只偏了几像素"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { CONVERSATION_CSS } from '../../lib/conversation-style.js'

const CLIENT_BUNDLE = readFileSync(new URL('../../lib/client.js', import.meta.url), 'utf8')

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

test('工位停止按钮收进输入卡：30px 高、12px 内缩、底部预留 46px', () => {
  // 三个非主业工位（网页 / 图文卡片 / 文字）与 PPT 共用同一内联输入器，
  // 这组数值是唯一口径；改回大胶囊或贴边都会在这里先失败。
  assert.match(CLIENT_BUNDLE, /\.dsdc-inline \.dsdc-box \{[^}]*padding: 12px 14px 46px;/)
  assert.match(CLIENT_BUNDLE, /\.dsdc-inline \.dsdc-composer-foot \{[^}]*bottom: 12px;/)
  assert.match(CLIENT_BUNDLE, /\.dsdc-inline \.dsdc-btn \{[^}]*height: 30px;[^}]*min-width: 52px;[^}]*padding: 0 12px;/)
})
