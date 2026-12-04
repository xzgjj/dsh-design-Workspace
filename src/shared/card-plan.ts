/**
 * 图文卡片的"计划层"（P22 卡片工位真引擎）。
 *
 * 设计复用 `dsh-guizang-design` 的图文卡片方法论（画幅 / 主题 / 版式配方 / 安全区），
 * 但代码为本项目自写：这里只定义**可校验、可降级**的数据形状，渲染在 `card-render.ts`。
 *
 * 归一化永不抛：模型给的字段缺失或越界时，取最近的安全值并记一条 warning，
 * 让界面能显示"降级原因"，而不是整组卡片打不开。
 */

import type { CardAspect, CardLayout, CardTheme } from './contract.js'

/** 画幅预设：沿用平台规格（小红书 3:4、公众号 21:9、方图 1:1）。 */
export const CARD_PRESETS: Record<CardAspect, { width: number; height: number; label: string }> = {
  '3:4': { width: 1080, height: 1440, label: '小红书 3:4' },
  '4:5': { width: 1080, height: 1350, label: '竖版 4:5' },
  '1:1': { width: 1080, height: 1080, label: '方图 1:1' },
  '21:9': { width: 2100, height: 900, label: '公众号 21:9' },
  '9:16': { width: 1080, height: 1920, label: '全屏 9:16' },
}

/** 主题预设：取自 guizang 的 Editorial / Swiss 两族，语义变量固定为纸/墨/强调。 */
export const CARD_THEMES: Record<CardTheme, { paper: string; ink: string; accent: string; accentInk: string; onAccent: string; label: string }> = {
  'ink-classic': { paper: '#f1efea', ink: '#0a0a0b', accent: '#111111', accentInk: '#111111', onAccent: '#f1efea', label: '墨黑经典' },
  'indigo-porcelain': { paper: '#f1f3f5', ink: '#0a1f3d', accent: '#315d93', accentInk: '#315d93', onAccent: '#f1f3f5', label: '青花靛蓝' },
  'forest-ink': { paper: '#f5f1e8', ink: '#1a2e1f', accent: '#2e6b4f', accentInk: '#2e6b4f', onAccent: '#f5f1e8', label: '森墨' },
  'kraft-paper': { paper: '#eedfc7', ink: '#2a1e13', accent: '#9b5a2e', accentInk: '#804212', onAccent: '#eedfc7', label: '牛皮纸' },
  dune: { paper: '#f0e6d2', ink: '#1f1a14', accent: '#8f7650', accentInk: '#705833', onAccent: '#f0e6d2', label: '沙丘' },
  'midnight-ink': { paper: '#0e0d0c', ink: '#ece2cf', accent: '#d4a04a', accentInk: '#e0ab56', onAccent: '#0e0d0c', label: '午夜墨金' },
  ikb: { paper: '#fafaf8', ink: '#0a0a0a', accent: '#002fa7', accentInk: '#002fa7', onAccent: '#ffffff', label: '克莱因蓝' },
  lemon: { paper: '#fafaf8', ink: '#0a0a0a', accent: '#ffd500', accentInk: '#7a5f00', onAccent: '#0a0a0a', label: '柠檬黄' },
  'lemon-green': { paper: '#fafaf8', ink: '#0a0a0a', accent: '#c5e803', accentInk: '#4a6400', onAccent: '#0a0a0a', label: '柠檬绿' },
  'safety-orange': { paper: '#fafaf8', ink: '#0a0a0a', accent: '#ff6b35', accentInk: '#c2410c', onAccent: '#ffffff', label: '安全橙' },
}

/** 版式配方：一页只做一件事，顺序即叙事。 */
export const CARD_LAYOUTS: Array<{ id: CardLayout; label: string; use: string }> = [
  { id: 'cover', label: '封面', use: '钩子标题 + 一句注脚；每组第一张' },
  { id: 'point', label: '观点', use: '一个观点 + 2~4 条短句' },
  { id: 'comparison', label: '对比', use: '两列对照，body 用「左｜右」两行' },
  { id: 'checklist', label: '清单', use: '可勾选条目，一行一条' },
  { id: 'quote', label: '引用', use: '大字引用 + 出处' },
  { id: 'end', label: '收尾', use: '一句话结论 / 行动号召' },
]

const ASPECTS = Object.keys(CARD_PRESETS) as CardAspect[]
const THEMES = Object.keys(CARD_THEMES) as CardTheme[]
const LAYOUTS = CARD_LAYOUTS.map(item => item.id)
const MAX_CARDS = 12
const MAX_TITLE = 40
/** 与 `station-payload.checkCard` 的正文上限一致：写入与载荷校验不能两套口径。 */
const MAX_BODY = 120

/** 计划层的一张卡片；`id` 由归一化补齐，模型可以不给。 */
export interface CardPlanItem {
  id: string
  layout: CardLayout
  title: string
  body: string
  image?: string
  footnote?: string
}

/** 计划层的一组卡片：画幅 + 主题 + 有序卡片。 */
export interface CardPlan {
  title: string
  aspect: CardAspect
  theme: CardTheme
  cards: CardPlanItem[]
}

export interface NormalizedCardPlan {
  plan: CardPlan
  warnings: string[]
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function clip(value: string, limit: number, field: string, warnings: string[]): string {
  if (value.length <= limit) return value
  warnings.push(`${field} 超过 ${limit} 字，已截断`)
  return value.slice(0, limit)
}

function normalizeItem(raw: unknown, index: number, warnings: string[]): CardPlanItem | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    warnings.push(`第 ${index + 1} 张不是对象，已跳过`)
    return null
  }
  const record = raw as Record<string, unknown>
  const title = clip(str(record.title), MAX_TITLE, `第 ${index + 1} 张标题`, warnings)
  const body = clip(str(record.body), MAX_BODY, `第 ${index + 1} 张正文`, warnings)
  if (title === '' && body === '') {
    warnings.push(`第 ${index + 1} 张标题与正文都为空，已跳过`)
    return null
  }
  let layout = record.layout as CardLayout
  if (!LAYOUTS.includes(layout)) {
    if (record.layout !== undefined) warnings.push(`第 ${index + 1} 张版式未知，按「观点」渲染`)
    layout = 'point'
  }
  const item: CardPlanItem = { id: str(record.id) || `c${index + 1}`, layout, title, body }
  const image = str(record.image)
  if (image !== '') item.image = image
  const footnote = clip(str(record.footnote), 40, `第 ${index + 1} 张注脚`, warnings)
  if (footnote !== '') item.footnote = footnote
  return item
}

function aspectOf(value: unknown, warnings: string[]): CardAspect {
  if (ASPECTS.includes(value as CardAspect)) return value as CardAspect
  if (value !== undefined) warnings.push(`画幅 ${String(value)} 不支持，已按 3:4`)
  return '3:4'
}

function themeOf(value: unknown, warnings: string[]): CardTheme {
  if (THEMES.includes(value as CardTheme)) return value as CardTheme
  if (value !== undefined) warnings.push(`主题 ${String(value)} 不支持，已按墨黑经典`)
  return 'ink-classic'
}

function itemsOf(list: unknown[], title: string, warnings: string[]): CardPlanItem[] {
  const items = list.slice(0, MAX_CARDS).map((item, index) => normalizeItem(item, index, warnings)).filter((item): item is CardPlanItem => item !== null)
  if (list.length > MAX_CARDS) warnings.push(`卡片最多 ${MAX_CARDS} 张，已截断`)
  if (items.length > 0) return items
  warnings.push('没有可用卡片，已生成一张封面兜底')
  return [{ id: 'c1', layout: 'cover', title, body: '' }]
}

/** 补封面并守上限：缺封面时插一张；补完仍超限就去掉末尾。 */
function withCover(title: string, cards: CardPlanItem[], warnings: string[]): CardPlanItem[] {
  if (cards.some(item => item.layout === 'cover')) return cards
  warnings.push('缺少封面，已在开头补一张')
  const next = [{ id: 'cover', layout: 'cover' as const, title, body: '' }, ...cards]
  if (next.length <= MAX_CARDS) return next
  warnings.push(`补封面后超过 ${MAX_CARDS} 张，已去掉末尾一张`)
  return next.slice(0, MAX_CARDS)
}

/**
 * 归一化外部输入（模型工具参数或旧载荷）。
 *
 * @param raw - 任意形状；缺字段会补默认值。
 * @returns 必定可渲染的计划 + 降级说明。
 */
export function normalizeCardPlan(raw: unknown): NormalizedCardPlan {
  const warnings: string[] = []
  const record = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const title = clip(str(record.title), 80, '卡片组标题', warnings) || '未命名卡片组'
  const aspect = aspectOf(record.aspect, warnings)
  const theme = themeOf(record.theme, warnings)
  const cards = withCover(title, itemsOf(Array.isArray(record.cards) ? record.cards : [], title, warnings), warnings)
  return { plan: { title, aspect, theme, cards }, warnings }
}

/** 把计划折回 `CardSet` 形状（存储用），保持与旧载荷兼容。 */
export function planToCards(plan: CardPlan, groupId: string): { aspect: CardAspect; groupId: string; theme: CardTheme; cards: Array<{ id: string; title: string; body: string; image?: string; status: 'ready'; layout: CardLayout; footnote?: string }> } {
  return {
    aspect: plan.aspect,
    groupId,
    theme: plan.theme,
    cards: plan.cards.map(item => ({
      id: item.id,
      title: item.title,
      body: item.body,
      status: 'ready' as const,
      layout: item.layout,
      ...(item.image === undefined ? {} : { image: item.image }),
      ...(item.footnote === undefined ? {} : { footnote: item.footnote }),
    })),
  }
}
