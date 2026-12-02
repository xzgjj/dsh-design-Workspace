/**
 * Op 形状校验（纯函数，无 I/O）。
 *
 * 只负责"这批 op 长得对不对"：未知 type 一律 `OP_UNSUPPORTED`（422），
 * 字段缺失或类型错误一律 `BAD_REQUEST`（400）。是否命中目标页由
 * `ops-apply.ts` 判定，因为那需要读稿件内容。
 */

import type { Aspect, Op } from './contract.js'
import { OP_TYPES } from './contract.js'
import { isNonEmptyString, isRecord } from './guards.js'

export interface OpIssue {
  code: 'BAD_REQUEST' | 'OP_UNSUPPORTED'
  message: string
}

export type ValidateResult = { ok: true; ops: Op[] } | { ok: false; issue: OpIssue }

type Check = (op: Record<string, unknown>) => OpIssue | null

const ASPECTS: readonly string[] = ['16:9', '4:5', '1:1']

function issue(code: OpIssue['code'], message: string): OpIssue {
  return { code, message }
}

function requireId(op: Record<string, unknown>): OpIssue | null {
  if (!isNonEmptyString(op.slideId)) return issue('BAD_REQUEST', 'op 缺少 slideId')
  return null
}

function checkUpdate(op: Record<string, unknown>): OpIssue | null {
  const base = requireId(op)
  if (base) return base
  if (!isRecord(op.patch)) return issue('BAD_REQUEST', 'update-slide 需要 patch 对象')
  if ('id' in op.patch) return issue('BAD_REQUEST', 'update-slide 不允许改 slideId')
  return null
}

function checkInsert(op: Record<string, unknown>): OpIssue | null {
  if (!isRecord(op.slide)) return issue('BAD_REQUEST', 'insert-slide 需要 slide 对象')
  const slide = op.slide
  if (!isNonEmptyString(slide.id)) return issue('BAD_REQUEST', '新页缺少 id')
  if (!isNonEmptyString(slide.layout)) return issue('BAD_REQUEST', '新页缺少 layout')
  if (typeof slide.title !== 'string') return issue('BAD_REQUEST', '新页缺少 title')
  if (op.after !== undefined && !isNonEmptyString(op.after)) {
    return issue('BAD_REQUEST', 'after 必须是页 id')
  }
  return null
}

function checkDelete(op: Record<string, unknown>): OpIssue | null {
  return requireId(op)
}

function checkMove(op: Record<string, unknown>): OpIssue | null {
  const base = requireId(op)
  if (base) return base
  if (!Number.isInteger(op.toIndex) || (op.toIndex as number) < 0) {
    return issue('BAD_REQUEST', 'toIndex 必须是非负整数')
  }
  return null
}

function checkDuplicate(op: Record<string, unknown>): OpIssue | null {
  const base = requireId(op)
  if (base) return base
  if (op.after !== undefined && !isNonEmptyString(op.after)) {
    return issue('BAD_REQUEST', 'after 必须是页 id')
  }
  return null
}

function checkLayout(op: Record<string, unknown>): OpIssue | null {
  const base = requireId(op)
  if (base) return base
  if (!isNonEmptyString(op.layout)) return issue('BAD_REQUEST', 'set-layout 需要 layout')
  if (op.variant !== undefined && typeof op.variant !== 'string') {
    return issue('BAD_REQUEST', 'variant 必须是字符串')
  }
  return null
}

function checkAdoptFrame(op: Record<string, unknown>): OpIssue | null {
  if (!isNonEmptyString(op.frameId)) return issue('BAD_REQUEST', 'adopt-frame 需要 frameId')
  return null
}

function checkScopeOp(kind: 'set-theme' | 'set-master', field: string, op: Record<string, unknown>): OpIssue | null {
  if (!isNonEmptyString(op[field])) return issue('BAD_REQUEST', `${kind} 需要 ${field}`)
  if (op.scope !== 'deck' && op.scope !== 'slide') return issue('BAD_REQUEST', `${kind} 的 scope 只能是 deck/slide`)
  if (op.scope === 'slide' && !isNonEmptyString(op.slideId)) {
    return issue('BAD_REQUEST', `${kind} 作用到单页时必须给 slideId`)
  }
  return null
}

function checkSplit(op: Record<string, unknown>): OpIssue | null {
  const base = requireId(op)
  if (base) return base
  if (op.at !== undefined && (!Number.isInteger(op.at) || (op.at as number) < 1)) {
    return issue('BAD_REQUEST', 'split-slide 的 at 必须是正整数')
  }
  return null
}

function checkMerge(op: Record<string, unknown>): OpIssue | null {
  if (!Array.isArray(op.slideIds) || op.slideIds.length < 2) {
    return issue('BAD_REQUEST', 'merge-slides 至少需要两页')
  }
  if (!op.slideIds.every(isNonEmptyString)) return issue('BAD_REQUEST', 'merge-slides 的 slideIds 必须是页 id')
  return null
}

function checkData(op: Record<string, unknown>): OpIssue | null {
  if (!isNonEmptyString(op.metricId)) return issue('BAD_REQUEST', 'set-data 需要 metricId')
  if (typeof op.value !== 'number' || !Number.isFinite(op.value)) {
    return issue('BAD_REQUEST', 'set-data 的 value 必须是有限数字')
  }
  return null
}

function checkTitle(op: Record<string, unknown>): OpIssue | null {
  if (typeof op.title !== 'string' || op.title.trim() === '') return issue('BAD_REQUEST', 'set-title 需要非空 title')
  return null
}

function checkAspect(op: Record<string, unknown>): OpIssue | null {
  if (typeof op.aspect !== 'string' || !ASPECTS.includes(op.aspect)) {
    return issue('BAD_REQUEST', 'set-aspect 只支持 16:9 / 4:5 / 1:1')
  }
  return null
}

const CHECKS: Record<string, Check> = {
  'update-slide': checkUpdate,
  'insert-slide': checkInsert,
  'delete-slide': checkDelete,
  'move-slide': checkMove,
  'duplicate-slide': checkDuplicate,
  'set-layout': checkLayout,
  'adopt-frame': checkAdoptFrame,
  'set-theme': op => checkScopeOp('set-theme', 'themeId', op),
  'set-master': op => checkScopeOp('set-master', 'masterId', op),
  'split-slide': checkSplit,
  'merge-slides': checkMerge,
  'set-data': checkData,
  'set-title': checkTitle,
  'set-aspect': checkAspect,
}

/**
 * 校验一批 op。
 *
 * @param raw - HTTP 请求里的 `ops` 字段（未知形状）。
 * @returns 全部合法时返回强类型数组，否则返回首个问题（整批拒绝）。
 */
export function validateOps(raw: unknown): ValidateResult {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, issue: issue('BAD_REQUEST', 'ops 必须是非空数组') }
  }
  const ops: Op[] = []
  for (const [index, item] of raw.entries()) {
    if (!isRecord(item)) return { ok: false, issue: issue('BAD_REQUEST', `第 ${index + 1} 条 op 不是对象`) }
    const type = item.type
    if (typeof type !== 'string' || !(OP_TYPES as readonly string[]).includes(type)) {
      return { ok: false, issue: issue('OP_UNSUPPORTED', `第 ${index + 1} 条 op 类型不支持：${String(type)}`) }
    }
    const check = CHECKS[type]
    if (!check) return { ok: false, issue: issue('OP_UNSUPPORTED', `第 ${index + 1} 条 op 类型不支持：${type}`) }
    const problem = check(item)
    if (problem) return { ok: false, issue: problem }
    ops.push(item as unknown as Op)
  }
  return { ok: true, ops }
}

/** 判断一个字符串是否是契约里的合法画幅。 */
function isAspect(value: unknown): value is Aspect {
  return typeof value === 'string' && ASPECTS.includes(value)
}

