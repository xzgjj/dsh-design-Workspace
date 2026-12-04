/**
 * 视觉检查：在本地对 `deck` 做一遍"不看渲染也知道"的体检（纯函数）。
 *
 * 为什么不全交给引擎：引擎的 `quality` 只在导出后给一次；工作台要"边改边看"，
 * 需要一个零 IO、可单测的检查器，先把明显的排版事故挡在导出之前。
 * 规则只报事实（超字数、空槽、图表缺列），不给主观审美结论。
 */

import type { Deck, Slide } from './contract.js'

export type IssueLevel = 'error' | 'warn' | 'info'

export interface ReviewIssue {
  slideId: string
  /** 1 起的页号，便于界面直接写"第 3 页"。 */
  slideNo: number
  code: string
  level: IssueLevel
  message: string
}

export interface ReviewResult {
  ok: boolean
  issues: ReviewIssue[]
  counts: { error: number; warn: number; info: number }
  /** 可直接展示的一句话结论。 */
  summary: string
}

const TITLE_SOFT = 28
const ITEM_SOFT = 72
const ITEMS_SOFT = 6
const NOTES_SOFT = 160
const MAX_SLIDES = 60

interface ChartLike {
  categories?: unknown
  series?: unknown
  values?: unknown
}

function arrayOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/** 图表数据可用性：类别 1–24、每个序列与类别等长、序列 1–6。 */
function chartIssues(slide: Slide, at: { slideNo: number; push: (code: string, level: IssueLevel, message: string) => void }): void {
  const chart = (slide.chart ?? {}) as ChartLike
  if (Object.keys(chart).length === 0) return
  const categories = arrayOf(chart.categories)
  if (categories.length === 0) return at.push('CHART_NO_CATEGORIES', 'error', '图表没有类别（categories），引擎会拒绝生成这一页')
  if (categories.length > 24) at.push('CHART_TOO_MANY_CATEGORIES', 'warn', `类别 ${categories.length} 个，超过 24 个后排字会挤在一起`)
  const series = arrayOf(chart.series)
  if (series.length === 0) return at.push('CHART_NO_SERIES', 'error', '图表没有序列（series）')
  if (series.length > 6) at.push('CHART_TOO_MANY_SERIES', 'warn', `序列 ${series.length} 条，超过 6 条颜色分不清`)
  for (const [index, item] of series.entries()) {
    const values = arrayOf((item as { values?: unknown }).values)
    if (values.length !== categories.length) {
      at.push('CHART_LENGTH_MISMATCH', 'error', `第 ${index + 1} 条序列有 ${values.length} 个值，与类别 ${categories.length} 个不一致`)
    }
  }
}

function slideIssues(slide: Slide, slideNo: number, push: (code: string, level: IssueLevel, message: string) => void): void {
  const title = (slide.title ?? '').trim()
  if (title === '') push('EMPTY_TITLE', 'error', '这一页没有标题')
  else if (title.length > TITLE_SOFT) push('TITLE_TOO_LONG', 'warn', `标题 ${title.length} 字，超过 ${TITLE_SOFT} 字会压到正文`)
  const items = slide.items ?? []
  if (items.length > ITEMS_SOFT) push('TOO_MANY_ITEMS', 'warn', `要点 ${items.length} 条，超过 ${ITEMS_SOFT} 条建议拆页`)
  for (const [index, item] of items.entries()) {
    const text = (typeof item.text === 'string' ? item.text : '').trim()
    if (text === '') push('EMPTY_ITEM', 'warn', `第 ${index + 1} 条要点是空的`)
    else if (text.length > ITEM_SOFT) push('ITEM_TOO_LONG', 'info', `第 ${index + 1} 条要点 ${text.length} 字，朗读时会赶`)
  }
  if ((slide.notes ?? '').trim().length > NOTES_SOFT) push('NOTES_TOO_LONG', 'info', `备注超过 ${NOTES_SOFT} 字，演练时按页讲不完`)
  if ((slide.notes ?? '').trim() === '') push('NO_NOTES', 'info', '这一页没有备注，演练时没有提示')
}

/**
 * 检查整稿。
 *
 * @param deck - 当前稿件。
 * @returns 问题清单与计数；`ok` 表示没有 error 级问题。
 */
export function reviewDeck(deck: Deck): ReviewResult {
  const issues: ReviewIssue[] = []
  const slides = deck.slides ?? []
  if (slides.length === 0) issues.push({ slideId: '', slideNo: 0, code: 'EMPTY_DECK', level: 'error', message: '稿件没有页面' })
  if (slides.length > MAX_SLIDES) issues.push({ slideId: '', slideNo: 0, code: 'TOO_MANY_SLIDES', level: 'warn', message: `共 ${slides.length} 页，超过 ${MAX_SLIDES} 页建议拆成两份` })
  for (const [index, slide] of slides.entries()) {
    const slideNo = index + 1
    const push = (code: string, level: IssueLevel, message: string): void => {
      issues.push({ slideId: slide.id, slideNo, code, level, message })
    }
    slideIssues(slide, slideNo, push)
    chartIssues(slide, { slideNo, push })
  }
  const counts = {
    error: issues.filter(item => item.level === 'error').length,
    warn: issues.filter(item => item.level === 'warn').length,
    info: issues.filter(item => item.level === 'info').length,
  }
  const summary = issues.length === 0
    ? `共 ${slides.length} 页，没有发现明显问题`
    : `${counts.error} 个必须修 / ${counts.warn} 个建议 / ${counts.info} 个提示`
  return { ok: counts.error === 0, issues, counts, summary }
}
