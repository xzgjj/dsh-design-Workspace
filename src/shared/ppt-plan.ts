/**
 * 计划归一：模型给的松 JSON → 合法 `Deck`（纯函数，无 IO）。
 *
 * 为什么不在本仓库再维护一份版式白名单：`dsh-ppt` 有 41 套 `layout` + `variant`，
 * 复制一份必然漂移。这里只校验结构（有没有标题、页数上限、字段类型），
 * 未知版式原样透传给引擎，由引擎在 `quality.issues` 里报错，界面上就是一处可见的提醒。
 *
 * 归一永不抛错：坏页被丢弃并在 `issues` 里记一条，好页照常成稿——用户拿到的是
 * "能用的一版 + 明确的缺口"，而不是一次 500。
 */

import type { Deck, Slide, SlideItem } from './contract.js'

/** `ok` 表示"没有页被丢弃且至少成一页"；降级提醒不算失败。 */
export interface PlanIssue {
  path: string
  message: string
}

export interface NormalizedPlan {
  ok: boolean
  deck: Deck
  issues: PlanIssue[]
}

export interface PlanOptions {
  /** 页数上限，默认 60；超出截断并记一条 issue。 */
  maxSlides?: number
  /** 缺省语言，默认 `zh`。 */
  language?: string
  /** 缺省主题，默认 `default`（适配层会映射成引擎的 swiss）。 */
  theme?: string
}

const MAX_SLIDES = 60
const MAX_TITLE = 60
const MAX_KICKER = 24
const MAX_BODY = 240
const MAX_BULLETS = 8
const MAX_ITEMS = 8

/** 允许原样透传给引擎的页面字段；其余键一律不进稿件。 */
const PASSTHROUGH = ['subtitle', 'chart', 'image', 'images', 'columns', 'rows', 'tableStyle', 'chrome', 'visual', 'formula', 'mermaid', 'reveal', 'cardMaterial', 'iconMode', 'themeId', 'masterId'] as const

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function clip(value: string, limit: number): string {
  return value.length > limit ? value.slice(0, limit) : value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function bulletsOf(value: unknown): string[] {
  if (typeof value === 'string') {
    const single = value.trim()
    return single === '' ? [] : [clip(single, MAX_BODY)]
  }
  if (!Array.isArray(value)) return []
  return value
    .map(item => textOf(item))
    .filter(item => item !== '')
    .slice(0, MAX_BULLETS)
    .map(item => clip(item, MAX_BODY))
}

function itemOf(value: unknown): SlideItem | null {
  if (typeof value === 'string') {
    const single = value.trim()
    return single === '' ? null : { title: clip(single, 120) }
  }
  if (!isRecord(value)) return null
  const title = clip(textOf(value.title) || textOf(value.text), 120)
  if (title === '') return null
  const detail = textOf(value.detail) || textOf(value.body)
  const tag = textOf(value.tag)
  const out: SlideItem = { title }
  if (tag !== '') out.tag = clip(tag, 24)
  if (detail !== '') out.detail = clip(detail, MAX_BODY)
  return out
}

function itemsOf(value: unknown): SlideItem[] {
  if (!Array.isArray(value)) return []
  return value.map(itemOf).filter((item): item is SlideItem => item !== null).slice(0, MAX_ITEMS)
}

/** 页 id 去重：第一页保留原 id，撞车的退成 `s{n}`，再撞就加后缀。 */
function uniqueId(candidate: string, index: number, taken: Set<string>): string {
  const base = candidate === '' ? `s${index + 1}` : candidate
  let id = base
  let n = 2
  while (taken.has(id)) {
    id = `${base}-${n}`
    n += 1
  }
  taken.add(id)
  return id
}

/** 版式缺必需槽位时降到要点页：引擎会直接 throw，降级比整稿 500 好。 */
const CHART_LAYOUTS = ['chart', 'chart-split', 'waterfall', 'radar']
const IMAGE_LAYOUTS = ['image']
const MEDIA_SLOTS = new Set(['chart', 'image', 'images'])

/** 图表能不能用：引擎遇到半截 chart 会直接 throw，这里先做最小齐步检查。 */
function chartUsable(raw: Record<string, unknown>): boolean {
  if (!isRecord(raw.chart)) return false
  const categories = raw.chart.categories
  const series = raw.chart.series
  if (!Array.isArray(categories) || categories.length < 1 || categories.length > 24) return false
  if (!Array.isArray(series) || series.length < 1 || series.length > 6) return false
  return series.every(item => isRecord(item) && Array.isArray(item.values) && item.values.length === categories.length)
}

function degrade(layout: string, raw: Record<string, unknown>): { layout: string; note: string } {
  if (CHART_LAYOUTS.includes(layout) && !chartUsable(raw)) return { layout: 'bullets', note: `版式 ${layout} 缺可用 chart（类别 1–24、系列等长），已降为 bullets` }
  if (IMAGE_LAYOUTS.includes(layout) && !isRecord(raw.image) && !Array.isArray(raw.images)) return { layout: 'bullets', note: `版式 ${layout} 缺 image/images，已降为 bullets` }
  return { layout, note: '' }
}

/**
 * 单页归一。
 *
 * @returns 缺标题的页返回 null，由调用方记一条 issue。
 */
function slideOf(raw: unknown, index: number, taken: Set<string>): { slide: Slide | null; message: string; notice: string } {
  if (!isRecord(raw)) return { slide: null, message: '页不是对象', notice: '' }
  const title = clip(textOf(raw.title), MAX_TITLE)
  if (title === '') return { slide: null, message: '缺 title', notice: '' }
  const wanted = textOf(raw.layout) || 'bullets'
  const { layout, note } = degrade(wanted, raw)
  const slide: Slide = {
    id: uniqueId(textOf(raw.id), index, taken),
    layout,
    title,
  }
  const kicker = textOf(raw.kicker)
  if (kicker !== '') slide.kicker = clip(kicker, MAX_KICKER)
  const takeaway = textOf(raw.takeaway)
  if (takeaway !== '') slide.takeaway = clip(takeaway, MAX_BODY)
  const source = textOf(raw.source)
  if (source !== '') slide.source = clip(source, 120)
  const notes = textOf(raw.notes)
  if (notes !== '') slide.notes = clip(notes, 600)
  const variant = textOf(raw.variant)
  if (variant !== '') slide.variant = clip(variant, 32)
  const bullets = bulletsOf(raw.bullets)
  if (bullets.length > 0) slide.bullets = bullets
  const items = itemsOf(raw.items)
  if (items.length > 0) slide.items = items
  const bag = slide as unknown as Record<string, unknown>
  // 降级页不能把 chart/image 一起带过去：引擎看到"非图版式却带 chart"会直接 throw。
  const keepMedia = note === ''
  for (const key of PASSTHROUGH) {
    const value = raw[key]
    if (!keepMedia && MEDIA_SLOTS.has(key)) continue
    if (value !== undefined && value !== null) bag[key] = value
  }
  return { slide, message: '', notice: note }
}

/**
 * 归一一份计划。
 *
 * @param input - 模型输出的松 JSON（或已存稿件）。
 * @param options - 上限、缺省语言与主题。
 */
export function normalizeDeckPlan(input: unknown, options: PlanOptions = {}): NormalizedPlan {
  const issues: PlanIssue[] = []
  if (!isRecord(input)) {
    return { ok: false, deck: { title: '未命名演示文稿', language: 'zh', theme: 'default', slides: [] }, issues: [{ path: '', message: '计划不是对象' }] }
  }
  const maxSlides = Math.max(1, options.maxSlides ?? MAX_SLIDES)
  const title = clip(textOf(input.title) || '未命名演示文稿', MAX_TITLE)
  const language = textOf(input.language) || options.language || 'zh'
  const theme = textOf(input.theme) || options.theme || 'default'
  const rawSlides = Array.isArray(input.slides) ? input.slides : []
  if (rawSlides.length === 0) issues.push({ path: 'slides', message: '没有页' })
  if (rawSlides.length > maxSlides) issues.push({ path: 'slides', message: `页数 ${rawSlides.length} 超出上限 ${maxSlides}，已截断` })
  const taken = new Set<string>()
  const slides: Slide[] = []
  let dropped = false
  rawSlides.slice(0, maxSlides).forEach((raw, index) => {
    const { slide, message, notice } = slideOf(raw, index, taken)
    if (slide === null) {
      issues.push({ path: `slides[${index}]`, message })
      dropped = true
      return
    }
    if (notice !== '') issues.push({ path: `slides[${index}]`, message: notice })
    slides.push(slide)
  })
  const deck: Deck = { title, language, theme, slides }
  const aspect = textOf(input.aspect)
  if (aspect !== '') deck.aspect = aspect as Deck['aspect']
  if (isRecord(input.data)) deck.data = input.data as Record<string, number>
  return { ok: slides.length > 0 && !dropped, deck, issues }
}

/** 计划里的页数上限，CLI 与校验文案共用。 */
export const PLAN_MAX_SLIDES = MAX_SLIDES
