/**
 * P19 画布工位单测：iframe 地址、无工程时不卡住、铺满（不再有说明行占高度）、按钮入口。
 *
 * 测的是 `lib/canvas-view.js`，不加载 drawai 画布（那是 iframe 里的事）。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { canvasSrc, drawaiCanvasSrc, createCanvasWorkbench } from '../../lib/canvas-view.js'

const t = (key) => key

/** 极简 React 桩：记录 element 树的 {type, props}，足以断言结构。 */
const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children } }
  },
  useState(initial) {
    return [initial, () => undefined]
  },
}

/** store 桩：只回放画布组件关心的两个字段。 */
function storeOf(selectedProject) {
  return { get: () => ({ selectedProject }) }
}

/** 画布组件产出的是 div，子节点里混着条件渲染的 null；按类型挑出 iframe。 */
function frameOf(tree) {
  return tree.props.children.find(child => child !== null && child.type === 'iframe')
}

test('iframe 地址带工程 id 并做 URL 编码；没有工程就是裸画布页', () => {
  assert.equal(canvasSrc('des-abc123'), '/des-design/api/canvas/page?projectId=des-abc123')
  assert.equal(canvasSrc('a b'), '/des-design/api/canvas/page?projectId=a%20b')
  assert.equal(drawaiCanvasSrc('des-abc123'), '/des-design/api/canvas/drawai/page?projectId=des-abc123')
  assert.equal(drawaiCanvasSrc('a b'), '/des-design/api/canvas/drawai/page?projectId=a%20b')
  assert.equal(drawaiCanvasSrc(null), '/des-design/api/canvas/drawai/page')
})

test('没选工程也能开画布：iframe 照样渲染，指向可新建的空态', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf(null) })
  const tree = Canvas()
  assert.equal(tree.props.className, 'dsd-canvas-stage')
  assert.equal(frameOf(tree).props.src, '/des-design/api/canvas/drawai/page')
})

test('画布铺满：没有常驻说明行，iframe 之外的子节点只有顶栏，剩下的全是空（条件位）', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf(null) })
  const tree = Canvas()
  const rendered = tree.props.children.filter(child => child !== null)
  assert.deepEqual(rendered.map(child => child.props.className), ['dsd-canvas-bar', 'dsd-canvas-frame'])
})

test('选了工程后指向该工程的画布', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf('des-abc123') })
  const frame = frameOf(Canvas())
  assert.equal(frame.type, 'iframe')
  assert.equal(frame.props.src, '/des-design/api/canvas/drawai/page?projectId=des-abc123')
  assert.equal(frame.props.className, 'dsd-canvas-frame')
  assert.equal(frame.props['data-testid'], 'canvas-frame')
})

test('顶栏只有保存位置与重新载入两个按钮（不占画布高度）', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf('des-abc123') })
  const bar = Canvas().props.children[0]
  assert.equal(bar.props.className, 'dsd-canvas-bar')
  assert.deepEqual(bar.props.children.map(button => button.props.children), ['canvas.where', 'canvas.reload'])
})
