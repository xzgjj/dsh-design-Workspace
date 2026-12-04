/**
 * 批注手势（P7）：在 iframe 文档上绑定框选与点选两种明确模式。
 *
 * 两种模式不靠"猜意图"：
 * - `region`：拖出矩形才记，抖动（< `REGION_MIN_PX`）丢弃；
 * - `point`：按下即记一个点，不画框，避免"看着像框选却记了点"。
 *
 * 事件挂在 iframe 内容上（捕获阶段），iframe 未加载完时由调用方在 `load` 后重绑；
 * 本模块只返回解绑函数，不持有 React 状态。
 */

import type { AnnotationMode } from '../../shared/annotations.js'
import { POINT_TAP_PX, REGION_MIN_PX, contextAt, framePointOf, toNormalized } from './anno-geometry.js'
import type { AnnotationCreateInput } from './ports.js'

/** 一次落点的回调；`create` 由组件层负责串行化与错误展示。 */
export type CreateHandler = (input: AnnotationCreateInput) => void

/** 绑定所需的最小面。 */
export interface InteractionDeps {
  frame: HTMLIFrameElement
  /** 用 ref 读当前模式：切模式不重绑监听。 */
  modeRef: { current: AnnotationMode }
  /** 页面缩放因子；缺省 1，缩放后坐标要先除回未缩放尺寸。 */
  zoomRef?: { current: number }
  onCreate: CreateHandler
}

/** 正在画的框：只存起点与节点，松手即清。 */
interface Drag {
  from: { x: number; y: number }
  marquee: HTMLDivElement
}

const MARQUEE_STYLE = [
  'position:fixed',
  'pointer-events:none',
  'border:1px dashed #2F5BFF',
  'background:rgba(47,91,255,.12)',
  'border-radius:2px',
  'z-index:2147483646',
]

/** 建一个新的选择框，起点即当前指针。 */
function marqueeAt(doc: Document, event: MouseEvent): HTMLDivElement {
  const marquee = doc.createElement('div')
  marquee.setAttribute('data-dsd-marquee', '')
  marquee.style.cssText = [
    ...MARQUEE_STYLE,
    `left:${String(event.clientX)}px`,
    `top:${String(event.clientY)}px`,
    'width:0px',
    'height:0px',
  ].join(';')
  return marquee
}

/** 鼠标拖到哪，框就跟到哪（始终用左上角 + 宽高，负方向也不出错）。 */
function trackMarquee(drag: Drag, event: MouseEvent): void {
  const left = Math.min(drag.from.x, event.clientX)
  const top = Math.min(drag.from.y, event.clientY)
  const { style } = drag.marquee
  style.left = `${String(left)}px`
  style.top = `${String(top)}px`
  style.width = `${String(Math.abs(event.clientX - drag.from.x))}px`
  style.height = `${String(Math.abs(event.clientY - drag.from.y))}px`
}

/** 松手时的判定：点选模式先记点，框选模式按位移阈值决定是否记框。 */
function settle(frame: HTMLIFrameElement, mode: AnnotationMode, zoom: number, drag: Drag, event: MouseEvent, create: CreateHandler): void {
  const dx = event.clientX - drag.from.x
  const dy = event.clientY - drag.from.y
  const from = framePointOf(frame, drag.from.x, drag.from.y, zoom)
  const to = framePointOf(frame, event.clientX, event.clientY, zoom)

  if (mode === 'point' || (Math.abs(dx) <= POINT_TAP_PX && Math.abs(dy) <= POINT_TAP_PX)) {
    const point = toNormalized(frame, to.x, to.y, zoom)
    create({ mode: 'point', box: { x: point.x, y: point.y, w: 0, h: 0 }, ...contextAt(frame, to.x, to.y, zoom) })
    return
  }
  if (Math.abs(dx) < REGION_MIN_PX || Math.abs(dy) < REGION_MIN_PX) return
  const a = toNormalized(frame, from.x, from.y, zoom)
  const b = toNormalized(frame, to.x, to.y, zoom)
  create({
    mode: 'region',
    box: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) },
    ...contextAt(frame, to.x, to.y, zoom),
  })
}

/**
 * 绑定手势，返回解绑函数。
 *
 * @param deps - 目标 iframe、模式 ref 与落点回调。
 * @returns 解绑函数；重复调用安全。
 */
export function bindAnnotationInteraction(deps: InteractionDeps): () => void {
  const { frame, modeRef, onCreate } = deps
  const zoomOf = (): number => deps.zoomRef?.current ?? 1
  const doc = frame.contentDocument
  if (doc === null) return () => {}

  let drag: Drag | null = null
  const clear = (): void => {
    drag?.marquee.remove()
    drag = null
  }

  const onDown = (event: MouseEvent): void => {
    if (event.button !== 0) return
    clear()
    const marquee = marqueeAt(doc, event)
    doc.body?.appendChild(marquee)
    drag = { from: { x: event.clientX, y: event.clientY }, marquee }
  }

  const onMove = (event: MouseEvent): void => {
    if (drag === null) return
    if (modeRef.current === 'point') return
    trackMarquee(drag, event)
  }

  const onUp = (event: MouseEvent): void => {
    if (drag === null) return
    const settled = drag
    clear()
    settle(frame, modeRef.current, zoomOf(), settled, event, onCreate)
  }

  const onKey = (event: KeyboardEvent): void => {
    // Esc 取消当前拖拽，不产生批注。
    if (event.key === 'Escape') clear()
  }

  doc.addEventListener('mousedown', onDown, true)
  doc.addEventListener('mousemove', onMove, true)
  doc.addEventListener('mouseup', onUp, true)
  doc.addEventListener('keydown', onKey, true)
  // 光标提示必须写在 iframe 文档里：跨文档不继承父窗口的 cursor。
  if (doc.body !== null) doc.body.style.cursor = modeRef.current === 'region' ? 'crosshair' : 'pointer'

  return () => {
    doc.removeEventListener('mousedown', onDown, true)
    doc.removeEventListener('mousemove', onMove, true)
    doc.removeEventListener('mouseup', onUp, true)
    doc.removeEventListener('keydown', onKey, true)
    clear()
  }
}
