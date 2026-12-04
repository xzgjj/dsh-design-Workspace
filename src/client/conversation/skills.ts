/**
 * 设计技能清单客户端（`/` 菜单用）。
 *
 * 只读 `/des-design/api/skills`；响应带 `complete`，调用方据此决定是否重试。
 * 接口失败返回 `complete=false` 而不是"已加载的空列表"，避免菜单永久为空。
 *
 * `station` 只影响菜单顺序（本工位技能置顶），失败或宿主不认时退回原始顺序。
 */

import type { FetchLike } from '../types.js'
import { API_PREFIX } from '../../shared/api-paths.js'

const PREFIX = API_PREFIX

/** 一条技能：`name` 是调用名，`label` 是界面名。 */
export interface SkillRow {
  name: string
  label: string
  description?: string
  modelInvocable?: boolean
  /** 当前落点的置顶项。 */
  pinned?: boolean
}

/** 技能目录快照；`complete=false` 表示注册表可能还没扫完。 */
export interface SkillCatalogView {
  rows: SkillRow[]
  complete: boolean
}

/**
 * 置顶项排前面，其余保持宿主顺序。
 *
 * 只做稳定排序：宿主已经排好时结果不变，宿主不认 `station` 时也能让 `pinned` 生效。
 *
 * @param rows - 技能清单。
 * @returns 新数组。
 */
export function orderSkills(rows: SkillRow[]): SkillRow[] {
  return [...rows].sort((left, right) => Number(right.pinned === true) - Number(left.pinned === true))
}

/**
 * 拉取技能目录。
 *
 * @param fetchImpl - 宿主注入的 fetch。
 * @param conversationId - 有会话时带上，宿主据此解析工作目录。
 * @param station - 当前落点（page/ppt/card/text），宿主据此置顶。
 */
export async function fetchSkills(fetchImpl: FetchLike, conversationId?: string, station?: string): Promise<SkillCatalogView> {
  const query = [
    conversationId === undefined || conversationId === '' ? '' : `conversation=${encodeURIComponent(conversationId)}`,
    station === undefined || station === '' ? '' : `station=${encodeURIComponent(station)}`,
  ].filter(item => item !== '').join('&')
  try {
    const response = await fetchImpl(`${PREFIX}/skills${query === '' ? '' : `?${query}`}`, { cache: 'no-store' })
    if (!response.ok) return { rows: [], complete: false }
    const payload = (await response.json()) as {
      ok?: boolean
      data?: { items?: unknown; complete?: unknown }
    } | null
    if (payload?.ok !== true || !Array.isArray(payload.data?.items)) return { rows: [], complete: false }
    const rows: SkillRow[] = []
    for (const item of payload.data.items) {
      if (typeof item !== 'object' || item === null) continue
      const row = item as { name?: unknown; label?: unknown; description?: unknown; modelInvocable?: unknown; pinned?: unknown }
      if (typeof row.name !== 'string' || row.name === '') continue
      rows.push({
        name: row.name,
        label: typeof row.label === 'string' && row.label !== '' ? row.label : row.name,
        ...(typeof row.description === 'string' && row.description !== '' ? { description: row.description } : {}),
        ...(typeof row.modelInvocable === 'boolean' ? { modelInvocable: row.modelInvocable } : {}),
        ...(row.pinned === true ? { pinned: true } : {}),
      })
    }
    return { rows: orderSkills(rows), complete: payload.data.complete !== false }
  } catch {
    return { rows: [], complete: false }
  }
}

/** 兼容旧调用点：只要清单，不要 `complete`。 */
export async function listSkills(fetchImpl: FetchLike, conversationId?: string, station?: string): Promise<SkillRow[]> {
  return (await fetchSkills(fetchImpl, conversationId, station)).rows
}
