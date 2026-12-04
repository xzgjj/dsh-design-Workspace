/**
 * 画面桥注入：幂等、插入位置、属性转义、帧地址编码。
 *
 * 桥只加一行 script，不碰引擎产物内容——所以 build 之后 `artifacts.html`
 * 的 sha256 仍可按引擎那一版核对。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { injectFrameBridge, frameUrl, frameHash, FRAME_BRIDGE_SRC } from '../../lib/host/index.js'
import { BRIDGE_JS } from '../../lib/host/index.js'

const PAGE = '<html><body><main id="deck"></main></body></html>'

test('注入在 </body> 之前，带只读与稿 id 属性', () => {
  const out = injectFrameBridge(PAGE, { deckId: 'deck-1' })
  assert.match(out, /<script data-dsd-ppt-bridge src="\/des-design\/api\/ppt01\/bridge\.js" defer data-readonly="false" data-deck-id="deck-1"><\/script><\/body>/)
  assert.ok(out.indexOf('</body>') > out.indexOf('data-dsd-ppt-bridge'))
})

test('重复注入幂等：已有标记就原样返回', () => {
  const once = injectFrameBridge(PAGE, { deckId: 'd' })
  assert.equal(injectFrameBridge(once, { deckId: 'other' }), once)
})

test('没有 body 时补在末尾，只读开关生效', () => {
  const out = injectFrameBridge('<html></html>', { readOnly: true, src: '/x/bridge.js' })
  assert.match(out, /data-readonly="true"/)
  assert.match(out, /src="\/x\/bridge\.js"/)
  assert.ok(out.startsWith('<html></html>'))
})

test('稿 id 只留安全字符，属性值转义', () => {
  const out = injectFrameBridge(PAGE, { deckId: 'a b"c<d>' })
  assert.match(out, /data-deck-id="abcd"/)
  assert.equal(injectFrameBridge(PAGE, { src: '"/><script>alert(1)</script>' }).includes('<script>alert(1)'), false)
})

test('帧地址按 1 起深链，非法页号不拼 hash', () => {
  assert.equal(frameHash(3), '#slide-3')
  assert.equal(frameHash(0), '')
  assert.equal(frameHash(null), '')
  assert.equal(frameUrl('deck 1', 2), '/des-design/api/ppt01/projects/deck%201/frames#slide-2')
  assert.equal(frameUrl('deck 1', null, { version: 'R3' }), '/des-design/api/ppt01/projects/deck%201/frames?v=R3')
  assert.equal(frameUrl('d', 1, { apiPrefix: '/api/ppt01' }), '/api/ppt01/projects/d/frames#slide-1')
})

test('桥地址是可核对常量', () => {
  assert.equal(FRAME_BRIDGE_SRC, '/des-design/api/ppt01/bridge.js')
})

test('内联桥：blob 文档里不带 src，脚本正文就在标签里', () => {
  const out = injectFrameBridge(PAGE, { deckId: 'd1', js: BRIDGE_JS })
  assert.match(out, /<script data-dsd-ppt-bridge data-readonly="false" data-deck-id="d1">/)
  assert.ok(!out.includes('src="/des-design/api/ppt01/bridge.js"'))
  assert.ok(out.includes('window.__dsdGoto = goto'))
})
