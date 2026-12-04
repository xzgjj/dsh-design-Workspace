/**
 * 数据与推演：把图表数据读成表格，按情景算出投影（纯函数）。
 *
 * 只做"同一组类别 × 若干情景"的线性推演，不做统计模型；
 * 推演结果可以一键写回图表，因此每一步都有对应 op。
 */

import type { Deck, Op, Slide } from './contract.js'

export interface SimScenario {
  name: string
  /** 相对基准的百分比变化，20 表示 +20%。 */
  deltaPct: number
}

export interface SimResult {
  categories: string[]
  base: number[]
  /** 每个情景一行投影值，顺序与入参一致。 */
  projected: Array<{ name: string; values: number[]; total: number; deltaPct: number }>
  baseTotal: number
  /** 最大值，用于画简易条形。 */
  peak: number
}

/** 把住数字：非法值按 0，负数保留（表示负增长也合法）。 */
function numberOr(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

function textOf(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

/** 读某页图表的第一条序列；字段不全时返回 `null`，界面据此提示"这页没有数据"。 */
export function readChart(slide: Slide): { categories: string[]; values: number[]; name: string } | null {
  const chart = slide.chart as { categories?: unknown; series?: unknown } | undefined
  if (chart === undefined) return null
  const categories = Array.isArray(chart.categories) ? chart.categories.map((item, index) => textOf(item, `项目 ${index + 1}`)) : []
  const series = Array.isArray(chart.series) ? chart.series : []
  const first = series[0] as { name?: unknown; values?: unknown } | undefined
  const values = Array.isArray(first?.values) ? first.values.map(numberOr) : []
  if (categories.length === 0 || values.length !== categories.length) return null
  return { categories, values, name: textOf(first?.name, '基准') }
}

/**
 * 线性推演。
 *
 * @param categories - 类别标签。
 * @param base - 基准值，长度须与类别一致。
 * @param scenarios - 情景；空情景按"基准"回显。
 */
export function simulate(categories: string[], base: number[], scenarios: SimScenario[]): SimResult {
  const cleanCategories = categories.map((item, index) => textOf(item, `项目 ${index + 1}`))
  const cleanBase = cleanCategories.map((_, index) => numberOr(base[index]))
  const baseTotal = cleanBase.reduce((sum, value) => sum + value, 0)
  const list = scenarios.length === 0 ? [{ name: '基准', deltaPct: 0 }] : scenarios
  const projected = list.map(scenario => {
    const values = cleanBase.map(value => Math.round(value * (1 + numberOr(scenario.deltaPct) / 100) * 100) / 100)
    return { name: textOf(scenario.name, '情景'), deltaPct: numberOr(scenario.deltaPct), values, total: values.reduce((sum, value) => sum + value, 0) }
  })
  const peak = Math.max(1, ...projected.map(item => item.total), baseTotal)
  return { categories: cleanCategories, base: cleanBase, projected, baseTotal, peak }
}

/**
 * 把推演值写回图表：只替换第一条序列的值，类别与其它序列不动。
 *
 * @param slide - 目标页。
 * @param values - 新值，长度须与类别一致。
 * @returns 可发给 `POST /ops` 的 op；长度不符或页无图表时返回 `null`。
 */
export function chartOp(slide: Slide, values: number[]): Op | null {
  const chart = slide.chart as { categories?: unknown; series?: unknown } | undefined
  if (chart === undefined) return null
  const categories = Array.isArray(chart.categories) ? chart.categories : []
  const series = Array.isArray(chart.series) ? [...chart.series] as Array<Record<string, unknown>> : []
  if (categories.length === 0 || values.length !== categories.length || series.length === 0) return null
  const first = series[0] ?? {}
  series[0] = { ...first, values: values.map(numberOr) }
  return { type: 'update-slide', slideId: slide.id, patch: { chart: { ...chart, series } } as Partial<Slide> }
}

/** 幻灯片里可以改数据的页：只列有合法图表的第一条序列。 */
export function dataSlides(deck: Deck): Array<{ slide: Slide; chart: NonNullable<ReturnType<typeof readChart>>; no: number }> {
  return (deck.slides ?? []).flatMap((slide, index) => {
    const chart = readChart(slide)
    return chart === null ? [] : [{ slide, chart, no: index + 1 }]
  })
}
