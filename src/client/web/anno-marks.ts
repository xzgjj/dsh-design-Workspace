/**
 * 批注标记的绘制（P7）：把每条批注画进 iframe 文档。
 *
 * 用像素而非百分比定位：`position:absolute` 在无定位祖先时以初始包含块为参照，
 * 百分比会落在视口而不是长文档上。徽标可点，区域本身不拦截页面交互。
 */

import type { Annotation } from '../../shared/annotations.js'
import { docSizeOf } from './anno-geometry.js'

const MARK_BASE = [
  'position:absolute',
  'z-index:2147483645',
  'border:1px solid rgba(47,91,255,.55)',
  'background:rgba(47,91,255,.10)',
  'border-radius:3px',
  'pointer-events:none',
]

const BADGE_STYLE = [
  'position:absolute',
  'left:0',
  'top:0',
  'transform:translate(-50%,-50%)',
  'min-width:18px',
  'height:18px',
  'line-height:18px',
  'padding:0 4px',
  'border-radius:9px',
  'background:#2F5BFF',
  'color:#fff',
  'font:600 11px/18px system-ui,-apple-system,sans-serif',
  'text-align:center',
  'pointer-events:auto',
  'cursor:pointer',
  'box-shadow:0 1px 3px rgba(0,0,0,.25)',
]

/** 区域批注画矩形，点批注只画一个零尺寸锚点（徽标自己带视觉）。 */
function geometryOf(item: Annotation, size: { width: number; height: number }): string[] {
  const left = `${String(item.anchor.box.x * size.width)}px`
  const top = `${String(item.anchor.box.y * size.height)}px`
  if (item.mode !== 'region') return [`left:${left}`, `top:${top}`, 'width:0px', 'height:0px']
  return [
    `left:${left}`,
    `top:${top}`,
    `width:${String(Math.max(1, item.anchor.box.w * size.width))}px`,
    `height:${String(Math.max(1, item.anchor.box.h * size.height))}px`,
  ]
}

/** 点徽标 = 看/改这条批注；阻止冒泡，免得又落一个新点。 */
function badgeOf(doc: Document, item: Annotation, onPick: (item: Annotation) => void): HTMLSpanElement {
  const badge = doc.createElement('span')
  badge.setAttribute('data-dsd-badge', String(item.seq))
  badge.style.cssText = BADGE_STYLE.join(';')
  badge.textContent = String(item.seq)
  badge.addEventListener('click', (event: Event) => {
    event.stopPropagation()
    event.preventDefault()
    onPick(item)
  })
  return badge
}

/** 画一条批注。 */
function markOf(doc: Document, item: Annotation, size: { width: number; height: number }, onPick: (item: Annotation) => void): HTMLDivElement {
  const mark = doc.createElement('div')
  mark.setAttribute('data-dsd-mark', item.id)
  mark.setAttribute('data-mode', item.mode)
  mark.style.cssText = [...MARK_BASE, ...geometryOf(item, size)].join(';')
  mark.title = item.note
  mark.appendChild(badgeOf(doc, item, onPick))
  return mark
}

/** 重画全部批注：先清旧标记，再按当前文档尺寸定位。 */
export function drawMarks(frame: HTMLIFrameElement, items: readonly Annotation[], onPick: (item: Annotation) => void): void {
  const doc = frame.contentDocument
  if (doc?.body == null) return
  for (const node of Array.from(doc.querySelectorAll('[data-dsd-mark]'))) node.remove()
  const size = docSizeOf(frame)
  for (const item of items) doc.body.appendChild(markOf(doc, item, size, onPick))
}
