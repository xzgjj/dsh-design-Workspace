/**
 * 设计技能清单客户端（`/` 菜单用）。
 *
 * 只读 `/des-design/api/skills`；宿主没装技能或接口失败时返回空数组，
 * 菜单仍保留"文件 / 目标 / 计划"三条固定命令。
 */

import type { FetchLike } from '../types.js'

const PREFIX = '/des-design/api'

/** 一条技能：`name` 是调用名，`label` 是界面名。 */
export interface SkillRow {
  name: string
  label: string
}

export async function listSkills(fetchImpl: FetchLike): Promise<SkillRow[]> {
  try {
    const response = await fetchImpl(`${PREFIX}/skills`, { cache: 'no-store' })
    if (!response.ok) return []
    const payload = (await response.json()) as { ok?: boolean; data?: { items?: unknown } } | null
    if (payload?.ok !== true || !Array.isArray(payload.data?.items)) return []
    const rows: SkillRow[] = []
    for (const item of payload.data.items) {
      if (typeof item !== 'object' || item === null) continue
      const row = item as { name?: unknown; label?: unknown }
      if (typeof row.name !== 'string' || row.name === '') continue
      rows.push({ name: row.name, label: typeof row.label === 'string' && row.label !== '' ? row.label : row.name })
    }
    return rows
  } catch {
    return []
  }
}
