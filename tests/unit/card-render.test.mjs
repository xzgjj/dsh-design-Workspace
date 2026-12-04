/**
 * 卡片真渲染（P22）：一份 HTML 定死画幅、主题令牌与版式标记。
 *
 * 只断言可观察的形状（@page 尺寸、CSS 变量、data-layout、转义），
 * 不断言具体排版数值——版式迭代不应把测试拖成"像素考古"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeCardPlan } from '../../lib/card-plan.js'
import { renderCardDeck } from '../../lib/card-render.js'

function render(input) {
  return renderCardDeck(normalizeCardPlan(input).plan)
}

test('3:4 默认主题：@page 与主题变量落到产物', () => {
  const html = render({ title: '标题', cards: [{ layout: 'cover', title: '你好', body: '一句注脚' }] })
  assert.match(html, /@page\{size:1080px 1440px;margin:0\}/)
  assert.match(html, /--paper:#f1efea/)
  assert.match(html, /data-theme="ink-classic"/)
  assert.match(html, /data-layout="cover"/)
})

test('21:9 会换画幅尺寸；主题变量跟着换', () => {
  const html = render({ aspect: '21:9', theme: 'ikb', title: '封面', cards: [{ layout: 'cover', title: 'A', body: '' }] })
  assert.match(html, /@page\{size:2100px 900px;margin:0\}/)
  assert.match(html, /--accent:#002fa7/)
})

test('六种版式都有稳定标记，对比版拆两列', () => {
  const html = render({
    title: '组',
    cards: [
      { layout: 'cover', title: '封面', body: '' },
      { layout: 'point', title: '观点', body: '一\n二' },
      { layout: 'comparison', title: '对比', body: '旧方案｜新方案' },
      { layout: 'checklist', title: '清单', body: '甲\n乙' },
      { layout: 'quote', title: '出处', body: '一句话' },
      { layout: 'end', title: '完', body: '' },
    ],
  })
  for (const layout of ['cover', 'point', 'comparison', 'checklist', 'quote', 'end']) {
    assert.match(html, new RegExp(`data-layout="${layout}"`))
  }
  assert.match(html, /card__cols/)
  assert.match(html, /card__checklist/)
  assert.match(html, /<blockquote>/)
})

test('HTML 转义：标题里的尖括号与引号不破坏结构', () => {
  const html = render({ title: '组', cards: [{ layout: 'point', title: '<script>alert(1)</script>', body: 'a & b' }] })
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /a &amp; b/)
})

test('无卡片也必出封面：空组仍是一份可打开的 HTML', () => {
  const html = render({ title: '空组', cards: [] })
  assert.match(html, /<!doctype html>/)
  assert.match(html, /data-layout="cover"/)
})
