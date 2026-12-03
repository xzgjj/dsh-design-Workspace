/**
 * 计划字段的归一化：模型返回的 `<plan>` 与工作台自己的计划共用同一套清洗规则。
 *
 * 规则只有三条：字符串剪到固定长度、类型只认四种工位、大纲只留前 10 条短句。
 */

import type { ProjectKind } from './contract.js'

const PROJECT_KINDS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']

/** 超出长度时保留前 `max - 1` 字并补省略号。 */
export function clipText(value: string, max: number): string {
 return value.length <= max ? value : `${value.slice(0, max - 1)}…`
}

/** 只认四种工位；其余一律按 PPT 处理。 */
export function kindOfPlan(value: unknown): ProjectKind {
 return typeof value === 'string' && PROJECT_KINDS.includes(value as ProjectKind) ? (value as ProjectKind) : 'ppt'
}

/** 大纲：丢掉非字符串与空白项，最多 10 条，每条剪到 24 字。 */
export function outlineOfPlan(value: unknown): string[] {
 if (!Array.isArray(value)) return []
 return value
  .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
  .slice(0, 10)
  .map(item => clipText(item.trim(), 24))
}
