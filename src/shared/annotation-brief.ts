/**
 * 批注 → 对话的提示词（P17）。
 *
 * 模型只看到这段文本，因此每个坐标都要带语义：模式、归一化位置、命中的文本、
 * 用户说明。纯函数，不读 DOM、不发请求；空批注返回空串，调用方据此禁用发送。
 */

import type { Annotation, AnnotationAnchor, AnnotationBox } from './annotations.js'

/** 拼提示词所需的最小上下文。 */
export interface AnnotationBriefInput {
  /** 页面标题（页签标题或工程页标题）。 */
  pageTitle: string
  /** 页面地址；本地 srcdoc 样例可以不传。 */
  pageUrl?: string
  /** 按编号升序的批注。 */
  items: readonly Annotation[]
}

/** 单条文本片段与说明的截断上限（与 DTO 的 200 / 2000 不同：提示词要更短）。 */
export const BRIEF_TEXT_MAX = 120
export const BRIEF_NOTE_MAX = 400

/** 去掉多余空白并截断；空串保持空串。 */
function clip(value: string, max: number): string {
  const text = value.replace(/\s+/gu, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, max)}…`
}

/** 坐标保留 3 位小数并去掉尾零：0.1200 → 0.12，0.0005 → 0.001。 */
function num(value: number): string {
  const fixed = value.toFixed(3)
  const trimmed = fixed.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
  return trimmed === '' ? '0' : trimmed
}

/** 落点描述：框选给四角，点选只给点。 */
function placeOf(mode: Annotation['mode'], box: AnnotationBox): string {
  if (mode === 'point') return `点选 (${num(box.x)},${num(box.y)})`
  return `框选 (${num(box.x)},${num(box.y)})–(${num(box.x + box.w)},${num(box.y + box.h)})`
}

/** 一条批注的正文：序号 + 落点 + 命中文本 + 说明。 */
function lineOf(item: Annotation, index: number): string {
  const anchor: AnnotationAnchor = item.anchor
  const parts = [placeOf(item.mode, anchor.box)]
  const text = anchor.text === undefined ? '' : clip(anchor.text, BRIEF_TEXT_MAX)
  if (text !== '') parts.push(`文本「${text}」`)
  const note = clip(item.note, BRIEF_NOTE_MAX)
  parts.push(note === '' ? '说明：仅位置，无文字说明' : `说明：${note}`)
  return `${String(index + 1)}) ${parts.join('｜')}`
}

/**
 * 渲染批注提示词。
 *
 * @param input - 页面上下文与批注列表。
 * @returns 可直接作为对话消息的文本；没有批注时返回空串。
 */
export function renderAnnotationBrief(input: AnnotationBriefInput): string {
  const items = [...input.items].sort((left, right) => left.seq - right.seq)
  if (items.length === 0) return ''
  const title = input.pageTitle.trim() === '' ? '未命名页面' : input.pageTitle.trim()
  const where = input.pageUrl === undefined || input.pageUrl.trim() === '' ? '' : `（${input.pageUrl.trim()}）`
  return [
    `[网页批注] 页面：${title}${where}`,
    ...items.map(lineOf),
    '请只修改被指出的位置，其余保持不变；改完给出新的页面版本。',
  ].join('\n')
}
