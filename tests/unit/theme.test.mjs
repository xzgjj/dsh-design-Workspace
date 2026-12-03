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

/**
 * 回归：开始页原先只有 `dsd-start-head` 等类名，没有任何 CSS 与背景，
 * 落到浏览器里就是纯白平铺——用户截图判为「太糟糕」。这里把视觉骨架锁死。
 */
test('工位开始页：共用一张背景图、hero 遮罩与液态玻璃控件、内联对话样式齐全且不引入紫色', async () => {
  const source = await readFile(BUNDLE, 'utf8')

  const inlineImages = (source.match(/data:image\/jpeg;base64,/g) ?? []).length
  assert.ok(inlineImages >= 1, `工位背景应内联进客户端产物，实际 ${inlineImages} 张`)

  assert.match(source, /\.dsd-start-hero\s*\{[^}]*background-size: cover/, 'hero 必须铺满背景图')
  assert.match(source, /\.dsd-start-veil\s*\{[^}]*backdrop-filter: blur/, '背景上必须有磨砂遮罩保证文字对比')
  assert.match(source, /\.dsd-start-icon\s*\{[^}]*backdrop-filter: blur/, '工位图标块必须是玻璃')
  assert.match(source, /\.dsd-glass-btn\s*\{[^}]*backdrop-filter: blur/, '开始页按钮必须是液态玻璃')
  assert.match(source, /\.dsd-chip-btn\s*\{[^}]*backdrop-filter: blur/, '示例 chip 必须是玻璃且带过渡')

  assert.match(source, /\.dsdc-input-row\s*\{/, '内联对话输入行必须有布局')
  assert.match(source, /\.dsdc-input\s*\{/, '内联对话 textarea 必须有样式')
  assert.match(source, /\.dsd-start-hero \.dsdc-input\s*\{[^}]*rgba\(255,255,255,\.12\)/, '开始页输入框要切成深色玻璃')
  assert.match(source, /\.dsd-start-hero \.dsdc-btn\[data-primary="true"\]\s*\{[^}]*rgba\(255,255,255,\.92\)/, '生成按钮用亮白玻璃，不用紫色')
  assert.doesNotMatch(source, /rgba\(128,106,255/, '按钮不得再用紫色强调')
})

