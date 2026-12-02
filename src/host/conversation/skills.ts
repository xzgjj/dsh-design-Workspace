/**
 * `/` 允许清单：只列设计相关技能。
 *
 * 宿主 `skills.list()` 返回的是技能摘要（名字/标题），这里按名字过滤，
 * 不把普通工具、MCP 工具或无关技能倒给用户（`SPEC-P2` §4.1）。
 */

import type { SkillOption } from '../../shared/chat-contract.js'
import { readSkillRows } from '../skill-rows.js'

interface SkillHost {
  get(name: string): unknown
}

export function skillNameOf(item: unknown): string {
  if (typeof item === 'string') return item
  if (typeof item !== 'object' || item === null) return ''
  const row = item as { name?: unknown; id?: unknown; title?: unknown }
  if (typeof row.name === 'string') return row.name
  if (typeof row.id === 'string') return row.id
  if (typeof row.title === 'string') return row.title
  return ''
}

const DESIGN_KEYS = ['ppt', 'deck', 'page', 'card', 'humanizer', 'de-ai', 'guizang'] as const

/** 是否允许出现在 `/` 菜单里。 */
function isDesignSkill(name: string): boolean {
  const lower = name.toLowerCase()
  return DESIGN_KEYS.some(key => lower.includes(key)) || lower.startsWith('design-')
}

function toOption(item: unknown): SkillOption | null {
  const name = skillNameOf(item)
  if (name === '') return null
  return isDesignSkill(name) ? { name, label: name } : null
}

function pickDesignSkills(rows: unknown[]): SkillOption[] {
  return rows.map(toOption).filter((row): row is SkillOption => row !== null).slice(0, 20)
}

/**
 * 读取允许清单；宿主缺失或抛错时返回空数组（入口仍可用）。
 *
 * @param host - 提供 `skills` 的宿主上下文。
 */
export async function listDesignSkills(host: SkillHost): Promise<SkillOption[]> {
  return pickDesignSkills(await readSkillRows(host))
}
