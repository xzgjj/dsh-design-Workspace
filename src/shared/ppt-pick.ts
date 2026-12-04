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

/** 可直接按文字命中的整字段（不含要点项）。 */
type TextField = Exclude<SlideField, { item: number }>

interface FieldReader {
  field: TextField
  read: (slide: Slide) => string | undefined
}

function same(a: string | undefined, b: string): boolean {
  return (a ?? '').replace(/\s+/g, ' ').trim() === b
}

/** 命中优先级：标题 → 引导词 → 结论 →（要点）→ 副标题 → 来源 → 备注。 */
const HEAD_FIELDS: readonly FieldReader[] = [
  { field: 'title', read: slide => slide.title },
  { field: 'kicker', read: slide => slide.kicker },
  { field: 'takeaway', read: slide => slide.takeaway },
]

const TAIL_FIELDS: readonly FieldReader[] = [
  // `subtitle` 尚未进入共享契约，按扩展字段读，避免为它单开一次版本。
  { field: 'subtitle', read: slide => (slide as Slide & { subtitle?: string }).subtitle },
  { field: 'source', read: slide => slide.source },
  { field: 'notes', read: slide => slide.notes },
]

function hitOf(slide: Slide, reader: FieldReader, clean: string): PickMatch | null {
  const value = reader.read(slide)
  return same(value, clean) ? { slide, field: reader.field, value: value ?? '' } : null
}

/**
 * 在指定页里找与 `text` 完全相等的字段。
 *
 * @param slide - 目标页。
 * @param text - 画面上被双击的文字（已由桥脚本去空白）。
 * @returns 命中字段；多处同字时按 `HEAD_FIELDS` → 要点 → `TAIL_FIELDS` 的顺序取第一个。
 */
export function matchPick(slide: Slide, text: string): PickMatch | null {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean === '') return null
  for (const reader of HEAD_FIELDS) {
    const hit = hitOf(slide, reader, clean)
    if (hit !== null) return hit
  }
  const items = slide.items ?? []
  const itemText = (item: SlideItem | undefined): string => (typeof item?.text === 'string' ? item.text : '')
  const itemIndex = items.findIndex(item => same(itemText(item), clean))
  if (itemIndex !== -1) return { slide, field: { item: itemIndex }, value: itemText(items[itemIndex]) }
  for (const reader of TAIL_FIELDS) {
    const hit = hitOf(slide, reader, clean)
    if (hit !== null) return hit
  }
  return null
}

/** 整字段 → patch 构造器；新增字段只加一行。 */
const PATCH_OF: Record<TextField, (value: string) => Partial<Slide>> = {
  title: value => ({ title: value }),
  kicker: value => ({ kicker: value }),
  takeaway: value => ({ takeaway: value }),
  notes: value => ({ notes: value }),
  subtitle: value => ({ subtitle: value } as Partial<Slide>),
  source: value => ({ source: value }),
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
  if (typeof match.field === 'object') {
    const items = [...(match.slide.items ?? [])]
    items[match.field.item] = { ...items[match.field.item], text: value }
    return { type: 'update-slide', slideId, patch: { items } }
  }
  return { type: 'update-slide', slideId, patch: PATCH_OF[match.field](value) }
}
