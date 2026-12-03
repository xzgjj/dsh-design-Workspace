/**
 * 预置样例页（P17）：两份页面必须与生成链同源、自包含、可直接批注。
 *
 * 这里锁的是"样例没被手改坏"：外链脚本/样式、缺 h1、丢正文，
 * 任何一条都会让批注联调退化成空页。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { WEB_SAMPLES, findWebSample } from '../../lib/web-samples.js'

test('两份样例：id 固定、名称可读、风格标记正确', () => {
  assert.equal(WEB_SAMPLES.length, 2)
  assert.deepEqual(WEB_SAMPLES.map(item => item.id), ['swiss-demo', 'editorial-demo'])
  for (const item of WEB_SAMPLES) {
    assert.ok(item.name.length >= 4)
  }
  assert.match(findWebSample('swiss-demo')?.html ?? '', /data-style="swiss"/)
  assert.match(findWebSample('editorial-demo')?.html ?? '', /data-style="editorial"/)
})

test('样例自包含：无外链脚本、无外链样式、无 http 资源', () => {
  for (const item of WEB_SAMPLES) {
    assert.equal(/<script\s+src=/i.test(item.html), false, `${item.id} 不应有外链脚本`)
    assert.equal(/<link[^>]+stylesheet/i.test(item.html), false, `${item.id} 不应有外链样式`)
    assert.equal(/https?:\/\//i.test(item.html), false, `${item.id} 不应引用在线资源`)
  }
})

test('样例可批注：有 title 与一级标题，正文不是占位句', () => {
  for (const item of WEB_SAMPLES) {
    assert.match(item.html, /<title>[^<]+<\/title>/)
    assert.match(item.html, /<h1[^>]*>/)
    assert.equal(item.html.includes('此节待补正文'), false, `${item.id} 应写真实正文`)
  }
})

test('未知 id 返回 undefined，由调用方提示而不是打开空页', () => {
  assert.equal(findWebSample('nope'), undefined)
})
