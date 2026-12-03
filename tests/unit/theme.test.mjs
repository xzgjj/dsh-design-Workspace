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
 * 回归：开始页原先只有 `dsd-start-head` 等类名，没有任何 CSS，
 * 落到浏览器里就是纯白平铺。背景保持应用原样，不复制参考图；
 * 页面只留标题、一层对话与玻璃控件，不再套大面板。
 */
test('工位开始页：不改背景、单层玻璃对话、玻璃控件与动效齐全且不引入紫色', async () => {
  const source = await readFile(BUNDLE, 'utf8')

  assert.doesNotMatch(source, /data:image\/jpeg;base64,/, '开始页不得内联背景图')
  assert.doesNotMatch(source, /\.dsd-start-hero\s*\{/, '大面板 hero 已移除')
  assert.doesNotMatch(source, /\.dsd-start-veil\s*\{/, '背景遮罩已移除')

  assert.match(source, /\.dsd-start-icon\s*\{[^}]*backdrop-filter: blur/, '工位图标块是浅色玻璃')
  assert.match(source, /\.dsd-glass-btn\s*\{[^}]*backdrop-filter: blur/, '开始页按钮是浅色玻璃')
  assert.match(source, /\.dsd-glass-btn\s*\{[^}]*transition:/, '按钮保留过渡动效')
  assert.match(source, /\.dsd-chip-btn\s*\{[^}]*backdrop-filter: blur/, '示例 chip 是玻璃且带过渡')

  assert.match(source, /\.dsd-page-start\s*\{[^}]*background: transparent/, '对话外只露页面底色')
  assert.doesNotMatch(source, /\.dsd-page-start\s*\{[^}]*min-height: calc\(100vh/, '开始页不再用空白撑满整页')
  assert.match(source, /\.dsdc-inline \.dsdc-composer\s*\{[^}]*height: 132px/, '输入卡按 P16 收紧到 132px（三行文本 + 一行脚注）')
  assert.doesNotMatch(source, /\.dsdc-inline\s*\{[^}]*background:/, '对话外不得再套白框')
  assert.match(source, /\.dsdc-inline \.dsdc-composer-foot\s*\{[^}]*position: absolute/, '脚注与发送压在卡片内部两角')
  // P19-1：新建已移到开始页右栏顶部，输入卡只保留脚注与发送。
  assert.doesNotMatch(source, /\.dsdc-inline \.dsdc-ghost\s*\{/, '输入卡里不再有新建按钮')
  assert.match(source, /\.dsd-start-new\s*\{[^}]*border-radius: 999px/, '新建按钮在右栏顶部，仍是胶囊形')
  assert.match(source, /\.dsdc-inline \.dsdc-input\s*\{[^}]*border: 0/, '输入区与卡片合并，不再套第二层框')
  assert.match(source, /\.dsdc-inline \.dsdc-btn\s*\{[^}]*transition:/, '发送按钮保留动效')
  assert.doesNotMatch(source, /rgba\(128,106,255/, '按钮不得再用紫色强调')
})



test('设置弹窗尺寸固定：切换页签不改变宽高，内容在 body 内滚动', async () => {
  const source = await readFile(BUNDLE, 'utf8')
  const rule = source.match(/\.dsd-set2\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.ok(rule !== '', '缺少 .dsd-set2 主规则')
  assert.match(rule, /width: min\(900px, 94vw\)/, '宽度按视口封顶，不随内容变化')
  assert.match(rule, /height: min\(760px, 88vh\)/, '高度固定为 760 / 88vh，不随页签内容变化')
  assert.doesNotMatch(rule, /height: auto/, '不得回到内容自适应')
  assert.doesNotMatch(rule, /max-height/, '固定高度后不再需要 max-height 兜底')
})