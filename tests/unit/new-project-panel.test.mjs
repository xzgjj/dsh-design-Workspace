/**
 * P27-2 新建演示文稿面板：玻璃材质、分段来源、尺寸不变。
 *
 * 只读客户端产物（`lib/client.js` 内含整份样式常量），防止样式回退成无材质的直给表单，
 * 也防止有人顺手改高度把面板撑变形。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

/** 取第一条规则体；选择器含属性时手动转义。 */
function rule(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
}

test('新建卡片是玻璃材质，尺寸沿用 16px 圆角而不是重做面板', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const card = rule(css, '.dsd-new-card[data-glass="true"]')
  assert.ok(card !== '', '缺少玻璃卡片规则')
  assert.match(card, /backdrop-filter: blur\(20px\)/, '卡片必须模糊背景')
  assert.match(card, /border-radius: 16px/, '圆角固定 16px')
  assert.match(card, /transition: box-shadow 180ms cubic-bezier/, '材质过渡 180ms')
})

test('来源做成三段等宽分段控件，选中态是白色浮起而不是换色块', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  assert.match(rule(css, '.dsd-new-seg'), /display: flex/, '分段容器横排')
  assert.match(rule(css, '.dsd-new-seg'), /backdrop-filter: blur\(12px\)/, '分段容器也是玻璃')
  const btn = rule(css, '.dsd-new-seg-btn')
  assert.match(btn, /flex: 1 1 0/, '三段等宽')
  assert.match(btn, /height: 32px/, '高度不变，仍是 32px')
  assert.match(btn, /transition: background 180ms/, '切换有动效')
  assert.match(rule(css, '.dsd-new-seg-btn[data-active="true"]'), /background: #FFFFFF/, '选中态用白底浮起')
})

test('输入聚焦有明确焦点环，且不改变原内边距', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const focus = rule(css, '.dsd-new-input:focus-visible')
  assert.ok(focus !== '', '缺少聚焦规则')
  assert.match(focus, /box-shadow: 0 0 0 3px rgba\(47, 91, 255, \.14\)/, '焦点环用蓝色弱光')
  assert.doesNotMatch(focus, /padding:/, '聚焦不得改内边距')
  assert.match(css, /\.dsd-new-body input[^{]*\{[^}]*padding: 6px 8px/, '输入内边距保持原值')
})

test('主按钮占满整行，次按钮保持原宽度', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const cta = rule(css, '.dsd-new-cta')
  assert.match(cta, /flex: 1 1 auto/, '主按钮吃掉剩余宽度')
  assert.match(cta, /justify-content: center/, '文案居中')
  assert.doesNotMatch(rule(css, '.dsd-new-foot'), /justify-content: center/, '页脚仍靠右排')
})

test('降级动效：reduced-motion 下四类材质都关过渡', async () => {
  const css = await readFile(BUNDLE, 'utf8')
  const chain = css.match(/\.dsd-new-card\[data-glass="true"\],[\s\S]*?\.dsd-new-cta \{ transition: none; \}/)?.[0] ?? ''
  assert.ok(chain !== '', '缺少针对新建面板的 reduced-motion 分支')
  for (const selector of ['.dsd-new-seg-btn', '.dsd-new-input', '.dsd-new-link', '.dsd-new-cta']) {
    assert.ok(chain.includes(selector), `${selector} 必须在降级分支内`)
  }
})

test('渲染结构：分段控件带 aria-pressed，卡片带 data-glass，旧页签渲染已移除', async () => {
  const js = await readFile(BUNDLE, 'utf8')
  assert.ok(js.includes('dsd-new-seg'), '渲染里必须有分段控件类名')
  assert.ok(js.includes('aria-pressed'), '分段按钮必须带 aria-pressed')
  assert.ok(js.includes("'data-glass'") || js.includes('"data-glass"'), '卡片必须带 data-glass')
  assert.equal((js.match(/dsd-new-tabs/g) ?? []).length, 1, '旧页签类名只剩样式规则，渲染不再使用')
})

test('提示只出现一处：文案不再重复两次', async () => {
  const js = await readFile(BUNDLE, 'utf8')
  assert.equal((js.match(/dsd-new-hint/g) ?? []).length, 1, '提示只渲染一次')
})
