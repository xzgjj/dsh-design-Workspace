/**
 * Op 应用（纯函数，无 I/O）。
 *
 * 在稿件副本上逐条应用；任一条命中不了目标页就整批失败并返回问题，
 * 调用方拿到的是"要么全新稿件、要么原样不动"，不存在半应用状态。
 */

import type { Deck, Op, Slide } from './contract.js'
import type { OpIssue } from './ops-validate.js'

export type ApplyResult =
  | { ok: true; deck: Deck; affected: string[] }
  | { ok: false; issue: OpIssue }

type Outcome = string[] | OpIssue
type Handler = (deck: Deck, op: Op) => Outcome

const FRAME_PENDING: OpIssue = {
  code: 'OP_UNSUPPORTED',
  message: '候选画框（frame）在 P3 接入，P1 不能采用',
}

function problem(message: string): OpIssue {
  return { code: 'OP_UNSUPPORTED', message }
}

function affected(slideId: string): string[] {
  return [slideId]
}

function indexOfSlide(deck: Deck, slideId: string): number {
  return deck.slides.findIndex(slide => slide.id === slideId)
}

function requireSlide(deck: Deck, slideId: string): { index: number; slide: Slide } | OpIssue {
  const index = indexOfSlide(deck, slideId)
  const slide = deck.slides[index]
  if (index < 0 || slide === undefined) return problem(`找不到页 ${slideId}`)
  return { index, slide }
}

function isIssue(value: unknown): value is OpIssue {
  return typeof value === 'object' && value !== null && 'code' in value && 'message' in value
}

function nextSlideId(deck: Deck): string {
  let max = 0
  for (const slide of deck.slides) {
    const match = /^s(\d+)$/.exec(slide.id)
    if (match?.[1]) max = Math.max(max, Number(match[1]))
  }
  let candidate = `s${max + 1}`
  while (deck.slides.some(slide => slide.id === candidate)) candidate = `s${Number(candidate.slice(1)) + 1}`
  return candidate
}

function insertAt(deck: Deck, slide: Slide, after?: string): string {
  const anchor = after === undefined ? deck.slides.length - 1 : indexOfSlide(deck, after)
  const index = anchor < 0 ? deck.slides.length : anchor + 1
  deck.slides.splice(index, 0, slide)
  return slide.id
}

function updateSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'update-slide') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  deck.slides[target.index] = { ...target.slide, ...op.patch, id: target.slide.id }
  return affected(op.slideId)
}

function insertSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'insert-slide') return problem('内部错误：op 类型不匹配')
  const id = insertAt(deck, { ...op.slide }, op.after)
  return affected(id)
}

function deleteSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'delete-slide') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  if (deck.slides.length <= 1) return problem('稿件至少保留一页')
  deck.slides.splice(target.index, 1)
  return affected(op.slideId)
}

function moveSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'move-slide') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  if (op.toIndex >= deck.slides.length) return problem(`toIndex ${op.toIndex} 超出页数`)
  const [moved] = deck.slides.splice(target.index, 1)
  if (moved === undefined) return problem(`找不到页 ${op.slideId}`)
  deck.slides.splice(op.toIndex, 0, moved)
  return affected(op.slideId)
}

function duplicateSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'duplicate-slide') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  const copyId = nextSlideId(deck)
  const copy: Slide = { ...target.slide, id: copyId }
  insertAt(deck, copy, op.after ?? op.slideId)
  return affected(copyId)
}

function setLayout(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-layout') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  const next: Slide = { ...target.slide, layout: op.layout }
  if (op.variant !== undefined) next.variant = op.variant
  deck.slides[target.index] = next
  return affected(op.slideId)
}

function setTheme(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-theme') return problem('内部错误：op 类型不匹配')
  if (op.scope === 'deck') {
    deck.theme = op.themeId
    return []
  }
  const target = requireSlide(deck, op.slideId ?? '')
  if (isIssue(target)) return target
  deck.slides[target.index] = { ...target.slide, themeId: op.themeId }
  return affected(target.slide.id)
}

function setMaster(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-master') return problem('内部错误：op 类型不匹配')
  if (op.scope === 'deck') {
    deck.masterId = op.masterId
    return []
  }
  const target = requireSlide(deck, op.slideId ?? '')
  if (isIssue(target)) return target
  deck.slides[target.index] = { ...target.slide, masterId: op.masterId }
  return affected(target.slide.id)
}

function splitSlide(deck: Deck, op: Op): Outcome {
  if (op.type !== 'split-slide') return problem('内部错误：op 类型不匹配')
  const target = requireSlide(deck, op.slideId)
  if (isIssue(target)) return target
  const items = target.slide.items ?? []
  const at = op.at ?? Math.ceil(items.length / 2)
  if (items.length === 0 || at <= 0 || at >= items.length) {
    return problem('split-slide 需要至少两条 items，且切分点落在中间')
  }
  const tailId = nextSlideId(deck)
  const tail: Slide = {
    ...target.slide,
    id: tailId,
    title: `${target.slide.title}（续）`,
    items: items.slice(at),
  }
  deck.slides[target.index] = { ...target.slide, items: items.slice(0, at) }
  insertAt(deck, tail, target.slide.id)
  return [target.slide.id, tailId]
}

function mergeSlides(deck: Deck, op: Op): Outcome {
  if (op.type !== 'merge-slides') return problem('内部错误：op 类型不匹配')
  const first = requireSlide(deck, op.slideIds[0] ?? '')
  if (isIssue(first)) return first
  const rest = op.slideIds.slice(1)
  const items = [...(first.slide.items ?? [])]
  for (const id of rest) {
    const target = requireSlide(deck, id)
    if (isIssue(target)) return target
    items.push(...(target.slide.items ?? []))
    deck.slides.splice(indexOfSlide(deck, id), 1)
  }
  deck.slides[indexOfSlide(deck, first.slide.id)] = { ...first.slide, items }
  return [first.slide.id, ...rest]
}

function setData(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-data') return problem('内部错误：op 类型不匹配')
  deck.data = { ...(deck.data ?? {}), [op.metricId]: op.value }
  return []
}

function setTitle(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-title') return problem('内部错误：op 类型不匹配')
  deck.title = op.title
  return []
}

function setAspect(deck: Deck, op: Op): Outcome {
  if (op.type !== 'set-aspect') return problem('内部错误：op 类型不匹配')
  deck.aspect = op.aspect
  return []
}

const HANDLERS: Record<string, Handler> = {
  'update-slide': updateSlide,
  'insert-slide': insertSlide,
  'delete-slide': deleteSlide,
  'move-slide': moveSlide,
  'duplicate-slide': duplicateSlide,
  'set-layout': setLayout,
  'set-theme': setTheme,
  'set-master': setMaster,
  'split-slide': splitSlide,
  'merge-slides': mergeSlides,
  'set-data': setData,
  'set-title': setTitle,
  'set-aspect': setAspect,
  'adopt-frame': () => FRAME_PENDING,
}

function cloneSlide(slide: Slide): Slide {
  const copy: Slide = { ...slide }
  if (slide.items !== undefined) copy.items = slide.items.map(item => ({ ...item }))
  return copy
}

function cloneDeck(deck: Deck): Deck {
  return { ...deck, slides: deck.slides.map(cloneSlide) }
}

/**
 * 在稿件副本上应用一批 op。
 *
 * @param deck - 原稿件，不会被修改。
 * @param ops - 已通过 `validateOps` 的 op。
 * @returns 成功给出新稿件与受影响页；失败给出首个问题，整批作废。
 */
export function applyOps(deck: Deck, ops: readonly Op[]): ApplyResult {
  const next = cloneDeck(deck)
  const touched = new Set<string>()
  for (const [index, op] of ops.entries()) {
    const handler = HANDLERS[op.type]
    if (!handler) {
      return { ok: false, issue: { code: 'OP_UNSUPPORTED', message: `第 ${index + 1} 条 op 类型不支持：${op.type}` } }
    }
    const outcome = handler(next, op)
    if (isIssue(outcome)) {
      return { ok: false, issue: { ...outcome, message: `第 ${index + 1} 条 op：${outcome.message}` } }
    }
    for (const id of outcome) touched.add(id)
  }
  return { ok: true, deck: next, affected: [...touched] }
}
