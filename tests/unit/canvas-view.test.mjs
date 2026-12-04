/**
 * 画布宿主单测（P19 建立，P29 改为常驻外壳 + 保存徽标）。
 *
 * 测的是 `lib/canvas-view.js` 的静态结构：地址拼装、常驻/隐藏、顶栏构成、徽标语气。
 * 交互（flush 握手、切换拦截）在 `canvas-save-bridge.test.mjs` 与集成测试里钉，
 * 这里用记录型 React 桩，不启动浏览器。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { canvasSrc, canvasTargetSrc, drawaiCanvasSrc, createCanvasHost } from '../../lib/canvas-view.js'

const t = (key, params) => (params === undefined ? key : `${key}${JSON.stringify(params)}`)

/** 记录型 React 桩：不跑 effect，不复渲染，只把 element 树摊平成可断言的形状。 */
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } }
  },
  useState(initial) {
    return [initial, () => undefined]
  },
  useEffect() {
    return undefined
  },
  useRef(initial) {
    return { current: initial }
  },
  Fragment: 'fragment',
}

/** store 桩：画布宿主只读当前选中工程。 */
function storeOf(selectedProject) {
  return { get: () => ({ selectedProject }) }
}

/** 摊平子节点（含条件渲染的 null）。 */
function kids(node) {
  const children = node.props.children
  if (Array.isArray(children)) return children.filter(child => child !== null)
  return children === null || children === undefined ? [] : [children]
}

/** 按 className 或 type 找子节点。 */
function pick(node, needle) {
  return kids(node).find(child => child.props.className === needle || child.type === needle)
}

test('地址拼装：工程 id 走编码，路径可选，重载代数只加缓存前缀', () => {
  assert.equal(canvasSrc('des-abc123'), '/des-design/api/canvas/page?projectId=des-abc123')
  assert.equal(canvasSrc('a b'), '/des-design/api/canvas/page?projectId=a%20b')
  assert.equal(drawaiCanvasSrc('des-abc123'), '/des-design/api/canvas/drawai/page?projectId=des-abc123')
  assert.equal(drawaiCanvasSrc(null), '/des-design/api/canvas/drawai/page')
  assert.equal(
    canvasTargetSrc({ projectId: 'des-abc123', path: 'D:\\图稿\\a.drawai', generation: 3 }),
    `/des-design/api/canvas/drawai/page?projectId=des-abc123&path=${encodeURIComponent('D:\\图稿\\a.drawai')}&v=3`,
  )
})

test('根节点带常驻标记：隐藏时只是 display:none，不卸载', () => {
  const Canvas = createCanvasHost({ React, t, store: storeOf('des-abc123') })

  const shown = Canvas({ visible: true })
  assert.equal(shown.props.className, 'dsd-canvas-stage')
  assert.equal(shown.props['data-visible'], 'true')
  // 初始状态是"还没绑定文件"，不能冒充已保存。
  assert.equal(shown.props['data-blocked'], 'false')

  const hidden = Canvas({ visible: false })
  assert.equal(hidden.props['data-visible'], 'false')
  assert.equal(pick(hidden, 'iframe').props.src, pick(shown, 'iframe').props.src)
})

test('没选工程也能画：iframe 指向空画布，照样铺满', () => {
  const Canvas = createCanvasHost({ React, t, store: storeOf(null) })
  const frame = pick(Canvas(), 'iframe')
  assert.equal(frame.props.src, '/des-design/api/canvas/drawai/page')
  assert.equal(frame.props.className, 'dsd-canvas-frame')
  assert.equal(frame.props['data-testid'], 'canvas-frame')
})

test('选了工程就指向该工程的画布', () => {
  const Canvas = createCanvasHost({ React, t, store: storeOf('des-abc123') })
  assert.equal(pick(Canvas(), 'iframe').props.src, '/des-design/api/canvas/drawai/page?projectId=des-abc123')
})

test('顶栏顺序：保存徽标在最左，右边是保存位置与重新载入', () => {
  const Canvas = createCanvasHost({ React, t, store: storeOf('des-abc123') })
  const bar = pick(Canvas(), 'dsd-canvas-bar')
  assert.deepEqual(bar.props.children.map(child => child.props.className), [
    'dsd-canvas-badge', 'dsd-canvas-bar-gap', 'dsd-btn dsd-btn-quiet', 'dsd-btn dsd-btn-quiet',
  ])
  assert.deepEqual(bar.props.children.slice(2).map(child => child.props.children), ['canvas.where', 'canvas.reload'])
})

test('徽标初值是 unbound（quiet），悬停能看见"还没绑定"的说明', () => {
  const Canvas = createCanvasHost({ React, t, store: storeOf('des-abc123') })
  const badge = pick(pick(Canvas(), 'dsd-canvas-bar'), 'dsd-canvas-badge')
  assert.equal(badge.props['data-tone'], 'quiet')
  assert.equal(badge.props['data-testid'], 'canvas-save-badge')
  assert.equal(badge.props.title, 'canvas.save.unboundHint')
})
