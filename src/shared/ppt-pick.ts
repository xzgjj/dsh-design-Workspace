/**
 * 画面双击改字：把"画面上点到的字"映射回工程字段（纯函数）。
 *
 * 画面是引擎产出的只读 HTML，节点与 `deck` 字段之间没有结构化 id；
 * 这里按"文字相等 + 结构优先级"定位到唯一个可编辑字段，再由宿主发一条 `update-slide`。
 * 定位失败不猜：返回 `null`，界面提示用手写面板改，避免把字改到别处去。
 */

import type { Op, Slide, SlideItem } from './contract.js'

/** 桥脚本回报的一次双击。 */
export interface FramePick {
  /** 1 起的页序号。 */
  index: number
  tag: string
  cls: string
  text: string
}

export type SlideField = 'title' | 'kicker' | 'takeaway' | 'subtitle' | 'source' | { item: number } | 'notes'

export interface PickMatch {
  slide: Slide
  field: SlideField
  /** 命中字段的当前值，便于编辑框预填。 */
  value: string
}

function same(a: string | undefined, b: string): boolean {
  return (a ?? '').replace(/\s+/g, ' ').trim() === b
}

/**
 * 在指定页里找与 `text` 完全相等的字段。
 *
 * @param slide - 目标页。
 * @param text - 画面上被双击的文字（已由桥脚本去空白）。
 * @returns 命中字段；多处同字时按"标题 → 引导词 → 结论 → 要点 → 副标题 → 来源 → 备注"的顺序取第一个。
 */
export function matchPick(slide: Slide, text: string): PickMatch | null {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean === '') return null
  if (same(slide.title, clean)) return { slide, field: 'title', value: slide.title }
  if (same(slide.kicker, clean)) return { slide, field: 'kicker', value: slide.kicker ?? '' }
  if (same(slide.takeaway, clean)) return { slide, field: 'takeaway', value: slide.takeaway ?? '' }
  const items = slide.items ?? []
  const itemText = (item: SlideItem | undefined): string => (typeof item?.text === 'string' ? item.text : '')
  const itemIndex = items.findIndex(item => same(itemText(item), clean))
  if (itemIndex !== -1) return { slide, field: { item: itemIndex }, value: itemText(items[itemIndex]) }
  const extra = slide as Slide & { subtitle?: string }
  if (typeof extra.subtitle === 'string' && same(extra.subtitle, clean)) return { slide, field: 'subtitle', value: extra.subtitle }
  if (same(slide.source, clean)) return { slide, field: 'source', value: slide.source ?? '' }
  if (same(slide.notes, clean)) return { slide, field: 'notes', value: slide.notes ?? '' }
  return null
}

/**
 * 把"改成什么"落成一条 op。
 *
 * @param match - `matchPick` 的结果。
 * @param next - 用户输入的新文字。
 * @returns 与当前值相同（去空白后）时返回 `null`，调用方不必发无效写。
 */
export function pickOp(match: PickMatch, next: string): Op | null {
  const value = next.replace(/\s+/g, ' ').trim()
  if (value === '' || value === match.value) return null
  const slideId = match.slide.id
  if (match.field === 'title') return { type: 'update-slide', slideId, patch: { title: value } }
  if (match.field === 'kicker') return { type: 'update-slide', slideId, patch: { kicker: value } }
  if (match.field === 'takeaway') return { type: 'update-slide', slideId, patch: { takeaway: value } }
  if (match.field === 'notes') return { type: 'update-slide', slideId, patch: { notes: value } }
  if (match.field === 'subtitle') return { type: 'update-slide', slideId, patch: { subtitle: value } as Partial<Slide> }
  if (match.field === 'source') return { type: 'update-slide', slideId, patch: { source: value } }
  const items = [...(match.slide.items ?? [])]
  items[match.field.item] = { ...items[match.field.item], text: value }
  return { type: 'update-slide', slideId, patch: { items } }
}
