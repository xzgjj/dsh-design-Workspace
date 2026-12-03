/**
 * 网页纯函数：单页 HTML 可截图、风格可切换、静态检查抓得到硬伤。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { PAGE_STYLES, auditPage, buildPageHtml, resolvePageStyle } from '../../lib/host/index.js'

const BRIEF = { title: '新品发布', kicker: 'PRODUCT LAUNCH', lede: '一句话说清价值。', sections: ['首屏', '卖点', '对比'], styleId: 'swiss', cta: '预约演示' }

test('单页 HTML 自包含：有 title/h1/分节，无外链脚本', () => {
  const html = buildPageHtml(BRIEF)
  assert.match(html, /<!doctype html>/)
  assert.match(html, /<title>新品发布<\/title>/)
  assert.match(html, /<h1>新品发布<\/h1>/)
  assert.match(html, /data-style="swiss"/)
  assert.equal((html.match(/<section class="sec">/g) ?? []).length, 3)
  assert.doesNotMatch(html, /<script/)
  assert.doesNotMatch(html, /https?:\/\//)
})

test('换风格只换样式，不改内容', () => {
  const a = buildPageHtml({ ...BRIEF, styleId: 'editorial' })
  const b = buildPageHtml({ ...BRIEF, styleId: 'soft' })
  assert.match(a, /data-style="editorial"/)
  assert.match(b, /data-style="soft"/)
  assert.match(a, /<h1>新品发布<\/h1>/)
  assert.match(b, /<h1>新品发布<\/h1>/)
  assert.notEqual(resolvePageStyle('editorial').tokens.bg, resolvePageStyle('soft').tokens.bg)
})

test('未知风格回落到第一套，不产生空白页', () => {
  assert.equal(resolvePageStyle('nope').id, PAGE_STYLES[0].id)
})

test('静态检查：空页 error、缺 h1 error、缺 alt warn', () => {
  assert.equal(auditPage('').some(item => item.code === 'EMPTY'), true)
  assert.equal(auditPage('<p>hi</p>').some(item => item.code === 'NO_H1'), true)
  const issues = auditPage('<title>t</title><h1>t</h1><img src="a.png">')
  assert.equal(issues.some(item => item.code === 'ALT_MISSING' && item.level === 'warn'), true)
})
