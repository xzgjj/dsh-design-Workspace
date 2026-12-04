/**
 * P26 浏览器面板纯逻辑：地址判定、空白态、缩放步进、宽度夹紧与持久化解析。
 *
 * 直接测 `lib/browser-model.js`；不启动浏览器、不搭 React。
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DOCK_MIN_PX,
  ZOOM_MAX,
  ZOOM_MIN,
  addressLabel,
  clampWidth,
  defaultWidth,
  isBlank,
  pageNameOf,
  pageRequestOf,
  pageUrlOf,
  parseZoom,
  resolveAddress,
  stepZoom,
  zoomFrameStyle,
  zoomPercent,
} from '../../lib/browser-model.js'

test('地址：http(s) 是外部页，站内 / 是工程页，其余非法', () => {
  assert.deepEqual(resolveAddress('https://example.com/a'), { kind: 'external', url: 'https://example.com/a' })
  assert.deepEqual(resolveAddress('  HTTP://Example.COM  '), { kind: 'external', url: 'HTTP://Example.COM' })
  assert.deepEqual(resolveAddress('/des-design/api/projects/x/page/page.html'), { kind: 'page', url: '/des-design/api/projects/x/page/page.html' })
  assert.deepEqual(resolveAddress(''), { kind: 'invalid', url: '' })
  assert.deepEqual(resolveAddress('   '), { kind: 'invalid', url: '' })
  assert.deepEqual(resolveAddress('ftp://example.com'), { kind: 'invalid', url: '' })
  // 协议相对地址不当作站内路径，否则 //evil 会被同源 iframe 加载。
  assert.deepEqual(resolveAddress('//evil.example'), { kind: 'invalid', url: '' })
})

test('生成结果是绝对路径时只取文件名：工程页路由不接受盘符', () => {
  assert.equal(pageNameOf('C:\\Users\\a\\exports\\page.html'), 'page.html')
  assert.equal(pageNameOf('/tmp/des/page.html'), 'page.html')
  assert.equal(pageNameOf(''), 'page.html')
  assert.equal(pageNameOf(null), 'page.html')
})

test('空白态只认 null：没有页面不挂 iframe', () => {
  assert.equal(isBlank(null), true)
  assert.equal(isBlank({ projectId: 'p', page: 'page.html', title: '页', url: '/' }), false)
})

test('缩放按步进夹在 60%–150%，浮点不累出 0.30000000000000004', () => {
  assert.equal(stepZoom(1, 0.1), 1.1)
  assert.equal(stepZoom(ZOOM_MAX, 0.1), ZOOM_MAX)
  assert.equal(stepZoom(ZOOM_MIN, -0.1), ZOOM_MIN)
  assert.equal(stepZoom(Number.NaN, 0.1), 1)
  assert.equal(stepZoom(0.7 + 0.2, 0), 0.9)
  assert.equal(zoomPercent(1), '100%')
  assert.equal(zoomPercent(0.75), '75%')
})

test('缩放样式先补偿尺寸再缩放：<100% 铺满，>100% 允许滚动', () => {
  assert.equal(zoomFrameStyle(1).width, '100%')
  assert.equal(zoomFrameStyle(0.8).width, '125%')
  assert.equal(zoomFrameStyle(1.5).width, '100%')
  assert.equal(zoomFrameStyle(1.2).transform, 'scale(1.2)')
})

test('宽度夹紧：320–720，且给左列至少留 320', () => {
  assert.equal(clampWidth(500, 1200), 500)
  assert.equal(clampWidth(100, 1200), DOCK_MIN_PX)
  assert.equal(clampWidth(900, 1200), 720)
  assert.equal(clampWidth(400, 600), 0, '总宽不足两列最小值时退化为覆盖模式')
  assert.equal(clampWidth(400, 0), 0)
  assert.equal(clampWidth(Number.NaN, 1200), 0)
})

test('默认宽度是 44%，并按可用宽度夹紧', () => {
  assert.equal(defaultWidth(1200), Math.round(1200 * 0.44))
  assert.equal(defaultWidth(500), 0)
})

test('持久化缩放：坏值与越界回落 100%', () => {
  assert.equal(parseZoom(null), 1)
  assert.equal(parseZoom(''), 1)
  assert.equal(parseZoom('1.2'), 1.2)
  assert.equal(parseZoom('2'), ZOOM_MAX)
  assert.equal(parseZoom('abc'), 1)
})

test('地址栏文案：工程页显示标题与文件名，内联示例单独标注', () => {
  assert.equal(addressLabel(null, ''), '')
  assert.equal(addressLabel({ projectId: 'p', page: 'page.html', title: '首页', url: '/x' }, ''), '首页 · page.html')
  assert.equal(addressLabel({ projectId: 'p', page: 's.html', title: '示例', url: '', html: '<p>x</p>' }, ''), '示例（内联示例）')
  assert.equal(addressLabel({ projectId: 'p', page: 'page.html', title: '首页', url: '/x' }, 'https://a.com'), 'https://a.com')
})

test('工程页地址编码：id 与文件名都转义，避免拼出第二个路径段', () => {
  assert.equal(pageUrlOf('des-1', 'page.html'), '/des-design/api/projects/des-1/page/page.html')
  assert.deepEqual(pageRequestOf('des-1', '标题'), {
    projectId: 'des-1',
    page: 'page.html',
    title: '标题',
    url: '/des-design/api/projects/des-1/page/page.html',
  })
  assert.equal(pageUrlOf('a/b', 'about page.html'), '/des-design/api/projects/a%2Fb/page/about%20page.html')
})
