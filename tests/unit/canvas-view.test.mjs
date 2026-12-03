/**
 * P8 画布工位单测：iframe 地址编码、无工程时的降级、组件产出形态。
 *
 * 测的是 `lib/canvas-view.js`，不加载 Excalidraw（那是 iframe 里的事）。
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

test('iframe 地址带工程 id 并做 URL 编码', () => {
  assert.equal(canvasSrc('des-abc123'), '/des-design/api/canvas/page?projectId=des-abc123')
  assert.equal(canvasSrc('a b'), '/des-design/api/canvas/page?projectId=a%20b')
  // P19：工位默认走 drawai 画布（点开即画布），内置画布地址保留但不再挂在这里。
  assert.equal(drawaiCanvasSrc('des-abc123'), '/des-design/api/canvas/drawai/page?projectId=des-abc123')
  assert.equal(drawaiCanvasSrc('a b'), '/des-design/api/canvas/drawai/page?projectId=a%20b')
})

test('没选工程时不渲染 iframe，只给一句提示', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf(null) })
  const tree = Canvas()
  assert.equal(tree.props.children[0].type, 'p')
  assert.equal(tree.props.children[0].props.children, 'canvas.pick')
  // 第二句是 DrawAI 提示：说明工位里就是 drawai 画布，点开即画。
  assert.equal(tree.props.children[1].props.children, 'canvas.drawai')
})

test('选了工程后渲染顶栏与指向该工程的 iframe', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf('des-abc123') })
  const tree = Canvas()
  assert.equal(tree.props.className, 'dsd-canvas-stage')
  const frame = tree.props.children[2]
  assert.equal(frame.type, 'iframe')
  assert.equal(frame.props.src, '/des-design/api/canvas/drawai/page?projectId=des-abc123')
  assert.equal(frame.props.className, 'dsd-canvas-frame')
  assert.equal(frame.props['data-testid'], 'canvas-frame')
})

test('顶栏带一个重新载入按钮', () => {
  const Canvas = createCanvasWorkbench({ React, t, store: storeOf('des-abc123') })
  const bar = Canvas().props.children[0]
  assert.equal(bar.props.className, 'dsd-canvas-bar')
  const button = bar.props.children[1]
  assert.equal(button.type, 'button')
  assert.equal(button.props.children, 'canvas.reload')
})
