/**
 * 视觉红线：淡暖白单色、无渐变、主操作暖墨、文字对比度达标。
 *
 * 只读客户端产物里的样式常量，防止旧渐变/光晕/低对比灰被改回来。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

function relativeLuminance(hex) {
  const channels = hex.match(/[0-9a-f]{2}/gi).map(part => parseInt(part, 16) / 255)
  const linear = channels.map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(a, b) {
  const first = relativeLuminance(a)
  const second = relativeLuminance(b)
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05)
}

test('淡暖白单色：页面/侧栏分层、暖墨主操作、无任何渐变', async () => {
  const source = await readFile(BUNDLE, 'utf8')

  assert.match(source, /--dsd-bg: #FDFCFB/)
  assert.match(source, /--dsd-rail: #FAF9F7/)
  assert.match(source, /--dsd-accent: #1B1A17/)
  assert.match(source, /--dsd-line: #EAE7E2/)
  assert.match(source, /--dsd-text-4: #767068/)
  assert.doesNotMatch(source, /linear-gradient/)
  assert.doesNotMatch(source, /radial-gradient/)
  assert.doesNotMatch(source, /#F5F5F7/)
  assert.doesNotMatch(source, /dsd-home-aura/)
})

test('四级文字灰对页面底全部满足 WCAG AA（≥4.5:1）', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const background = '#FDFCFB'
  const levels = ['#1B1A17', '#3B3934', '#706B64', '#767068']

  for (const color of levels) {
    assert.match(source, new RegExp(color), `样式里缺少 ${color}`)
    const ratio = contrast(color, background)
    assert.ok(ratio >= 4.5, `${color} 对 ${background} 只有 ${ratio.toFixed(2)}:1，低于 AA 4.5:1`)
  }
})

/**
 * 回归：`.dsd-nav-group > span`（0,1,1）曾压过 `.dsd-nav-pill`（0,1,0），
 * 把胶囊变成流内元素 —— 尺寸错位、每组还多占 34px、无选中组露出黑色括号。
 */
test('导航胶囊：专属组标题类名、绝对定位、无选中项时隐藏、指示条不再是墨黑粗边', async () => {
  const source = await readFile(BUNDLE, 'utf8')

  assert.doesNotMatch(source, /\.dsd-nav-group > span/, '泛化 `> span` 选择器会把胶囊拉回文档流')
  assert.match(source, /\.dsd-nav-group-label\s*\{/, '组标题必须有专属类名')
  assert.match(source, /\.dsd-nav-group > \.dsd-nav-pill\s*\{[^}]*position: absolute/)
  assert.match(source, /\.dsd-nav-group > \.dsd-nav-pill\s*\{[^}]*visibility: hidden/)
  assert.doesNotMatch(source, /inset 2px 0 0 var\(--dsd-accent\)/, '胶囊指示条不得再用墨黑实色')
  assert.match(source, /inset 2px 0 0 rgba\(27,26,23,\.18\)/)
})
