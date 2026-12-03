/**
 * 计划块解析（S0）：Agent 回合的正文里夹带一份 `<plan>` JSON，这里把它剥出来。
 *
 * 为什么不让 Agent 额外调一次"规划器"：Agent 回合本身就是多步的，再打一次模型
 * 会把延迟翻倍，而且两次回答容易互相矛盾。约定如下：
 *
 * ```
 * 正文……
 * <plan>{"kind":"ppt","title":"季度复盘","outline":["封面","结论"]}</plan>
 * ```
 *
 * 解析失败只丢计划，不丢正文；正文里不会残留 `<plan>` 标签。
 */

import type { PlanView } from './chat-contract.js'
import type { ProjectKind } from './contract.js'
import { validateOps } from './ops-validate.js'

const KINDS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']

const PLAN_TAG = /<plan>([\s\S]*?)<\/plan>/i
const PLAN_FENCE = /```plan\s*([\s\S]*?)```/i

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`
}

function kindOf(value: unknown): ProjectKind {
  return typeof value === 'string' && KINDS.includes(value as ProjectKind) ? (value as ProjectKind) : 'ppt'
}

function outlineOf(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .slice(0, 10)
    .map(item => clip(item.trim(), 24))
}

/**
 * 从正文里取出计划块。
 *
 * @param raw - Agent 的完整回答。
 * @param model - 当前模型标签，写进计划便于排查。
 * @returns 去掉计划块后的正文，以及解析出的计划（没有就是 null）。
 */
export function extractPlanBlock(raw: string, model = ''): { text: string; plan: PlanView | null } {
  const match = PLAN_TAG.exec(raw) ?? PLAN_FENCE.exec(raw)
  if (match === null) return { text: raw.trim(), plan: null }
  const body = match[1] ?? ''
  const text = `${raw.slice(0, match.index)}${raw.slice(match.index + match[0].length)}`.trim()
  try {
    const parsed = JSON.parse(body.trim()) as { kind?: unknown; title?: unknown; outline?: unknown; ops?: unknown }
    const outline = outlineOf(parsed.outline)
    if (outline.length === 0) return { text, plan: null }
    const title = typeof parsed.title === 'string' && parsed.title.trim() !== '' ? clip(parsed.title.trim(), 30) : '未命名草稿'
    const checked = Array.isArray(parsed.ops) ? validateOps(parsed.ops) : null
    const ops = checked?.ok === true ? (checked.ops as PlanView['ops']) : []
    return { text, plan: { kind: kindOf(parsed.kind), title, outline, ops, model } }
  } catch {
    // JSON 坏了只是没有计划，正文照常返回；不把半截 JSON 留给用户看。
    return { text, plan: null }
  }
}
