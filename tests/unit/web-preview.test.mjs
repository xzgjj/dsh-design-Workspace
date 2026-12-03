/**
 * P7 页签接线层单测：URL 口径、服务解析、注册描述符、打开参数、坐标夹紧。
 *
 * 直接测 `lib/web-preview.js`（构建产出的 Node ESM），不启动浏览器 bundle。
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { PREVIEW_TAB_ID, openWebPreview, previewUrlOf, readSidebar, registerWebPreview } from '../../lib/web-preview.js'
import { normalizeBox, DEFAULT_PAGE } from '../../lib/web-preview-tab.js'

/** 最小 React 桩：注册页签时不渲染，只要求 createElement 存在。 */
const ReactStub = { createElement: () => null }

/** 翻译桩：原样回显 key，便于断言没有硬编码中文。 */
const t = (key) => key

const fetchStub = async () => {
  throw new Error('this unit test never fetches')
}

/** 记录调用的假 right-sidebar。 */
function fakeSidebar() {
  const calls = { registerTab: [], openTab: [] }
  return {
    calls,
    registerTab(descriptor) {
      calls.registerTab.push(descriptor)
      return () => calls.registerTab.push('disposed')
    },
    openTab(seed) {
      calls.openTab.push(seed)
    },
  }
}

test('previewUrlOf 用同源直出路由，默认页是 page.html', () => {
  assert.equal(previewUrlOf({ projectId: 'des-abcdef' }), '/des-design/api/projects/des-abcdef/page/page.html')
  assert.equal(previewUrlOf({ projectId: 'des-abcdef', page: 'about page.html' }), '/des-design/api/projects/des-abcdef/page/about%20page.html')
  assert.equal(DEFAULT_PAGE, 'page.html')
})

test('readSidebar 缺少服务或方法时返回 null，取服务抛错也返回 null', () => {
  assert.equal(readSidebar({ slots: {} }), null)
  // 只有一半方法（缺 openTab）不算可用服务，否则打开按钮会静默失效。
  assert.equal(readSidebar({ get: () => ({ registerTab() {} }) }), null)

  const service = fakeSidebar()
  assert.equal(readSidebar({ get: name => (name === 'betterSidebar' ? service : undefined) }), service)
  // 只有属性、没有 get 的宿主也要能取到。
  assert.equal(readSidebar({ betterSidebar: service }), service)
  // get 抛错（未注入）时降级，不阻断面板。
  assert.equal(readSidebar({ get: () => { throw new Error('not injected') } }), null)
})

test('registerWebPreview 注册一个按 projectId:page 去重的页签，并能解绑', () => {
  const sidebar = fakeSidebar()
  const dispose = registerWebPreview({ get: () => sidebar }, { React: ReactStub, t, fetchImpl: fetchStub })

  assert.equal(sidebar.calls.registerTab.length, 1)
  const descriptor = sidebar.calls.registerTab[0]
  assert.equal(descriptor.id, PREVIEW_TAB_ID)
  assert.equal(descriptor.single, undefined, '不同工程的页签应各自独立')
  assert.equal(descriptor.title(), 'web.tab.title')
  assert.equal(descriptor.description(), 'web.tab.description')
  assert.equal(typeof descriptor.component, 'function')

  // 同工程同页得到同一个键；换页或换工程得到不同的键。
  assert.equal(descriptor.dedupeKey({ meta: { projectId: 'des-a' } }), 'des-a:page.html')
  assert.equal(descriptor.dedupeKey({ meta: { projectId: 'des-a', page: 'about.html' } }), 'des-a:about.html')
  assert.notEqual(descriptor.dedupeKey({ meta: { projectId: 'des-b' } }), descriptor.dedupeKey({ meta: { projectId: 'des-a' } }))
  assert.equal(descriptor.dedupeKey({}), ':page.html')

  dispose()
  assert.equal(sidebar.calls.registerTab[1], 'disposed')
})

test('registerWebPreview 在宿主没有右侧栏时不注册也不抛错', () => {
  const dispose = registerWebPreview({}, { React: ReactStub, t, fetchImpl: fetchStub })
  assert.equal(typeof dispose, 'function')
  assert.equal(dispose(), undefined)
})

test('openWebPreview 打开页签并带上工程与页面元数据', () => {
  const sidebar = fakeSidebar()
  const ctx = { get: () => sidebar }
  assert.equal(openWebPreview(ctx, { projectId: 'des-abcdef', title: '落地页' }), true)

  const seed = sidebar.calls.openTab[0]
  assert.equal(seed.type, PREVIEW_TAB_ID)
  assert.equal(seed.title, '落地页')
  assert.equal(seed.url, '/des-design/api/projects/des-abcdef/page/page.html')
  assert.deepEqual(seed.meta, { projectId: 'des-abcdef', page: 'page.html' })

  // 没有为 title 传值时有可读的默认标题。
  openWebPreview(ctx, { projectId: 'des-abcdef', page: 'about.html' })
  assert.equal(sidebar.calls.openTab[1].title, '网页预览')
  assert.equal(sidebar.calls.openTab[1].url, '/des-design/api/projects/des-abcdef/page/about.html')
})

test('openWebPreview 在宿主没有右侧栏时返回 false（调用方据此降级）', () => {
  assert.equal(openWebPreview({}, { projectId: 'des-abcdef' }), false)
})

test('normalizeBox 归一化两点成矩形，并且夹在 0..1', () => {
  const rect = { left: 100, top: 50, width: 200, height: 100 }
  const box = normalizeBox(rect, { x: 150, y: 100 }, { x: 250, y: 140 })
  assert.deepEqual(box, { x: 0.25, y: 0.5, w: 0.5, h: 0.4 })

  // 反向拖拽与正向拖拽得到同一个矩形。
  assert.deepEqual(normalizeBox(rect, { x: 250, y: 140 }, { x: 150, y: 100 }), box)

  // 超出边界（含滚动偏移）被夹紧。
  const clamped = normalizeBox(rect, { x: -400, y: -400 }, { x: 900, y: 900 }, { x: 10, y: 10 })
  assert.deepEqual(clamped, { x: 0, y: 0, w: 1, h: 1 })
})
