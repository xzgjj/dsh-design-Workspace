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

/** 接口失败或不完整时的返回值；菜单据此重试。 */
const EMPTY: SkillCatalogView = { rows: [], complete: false }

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
 * 组装查询串；没有参数时返回空串（调用方据此决定要不要加 `?`）。
 *
 * @param conversationId - 会话 id，空串/缺省时忽略。
 * @param station - 当前落点，空串/缺省时忽略。
 */
export function skillQuery(conversationId?: string, station?: string): string {
  return [
    conversationId === undefined || conversationId === '' ? '' : `conversation=${encodeURIComponent(conversationId)}`,
    station === undefined || station === '' ? '' : `station=${encodeURIComponent(station)}`,
  ].filter(item => item !== '').join('&')
}

/**
 * 把响应里的一项规范化成 `SkillRow`。
 *
 * 坏行返回 `null` 而不是抛错：一项脏数据不该让整张菜单变空。
 *
 * @param item - 响应数组里的未知元素。
 */
export function skillRowOf(item: unknown): SkillRow | null {
  if (typeof item !== 'object' || item === null) return null
  const row = item as { name?: unknown; label?: unknown; description?: unknown; modelInvocable?: unknown; pinned?: unknown }
  if (typeof row.name !== 'string' || row.name === '') return null
  return {
    name: row.name,
    label: typeof row.label === 'string' && row.label !== '' ? row.label : row.name,
    ...(typeof row.description === 'string' && row.description !== '' ? { description: row.description } : {}),
    ...(typeof row.modelInvocable === 'boolean' ? { modelInvocable: row.modelInvocable } : {}),
    ...(row.pinned === true ? { pinned: true } : {}),
  }
}

/**
 * 解析 `/skills` 的响应体。
 *
 * @param payload - 已 `json()` 的未知值。
 * @returns 规范化后的清单；信封不对时返回 `EMPTY`。
 */
export function parseSkillCatalog(payload: unknown): SkillCatalogView {
  const body = payload as { ok?: boolean; data?: { items?: unknown; complete?: unknown } } | null
  if (body?.ok !== true || !Array.isArray(body.data?.items)) return EMPTY
  const rows = body.data.items.map(skillRowOf).filter((row): row is SkillRow => row !== null)
  return { rows: orderSkills(rows), complete: body.data.complete !== false }
}

/**
 * 拉取技能目录。
 *
 * @param fetchImpl - 宿主注入的 fetch。
 * @param conversationId - 有会话时带上，宿主据此解析工作目录。
 * @param station - 当前落点（page/ppt/card/text），宿主据此置顶。
 */
export async function fetchSkills(fetchImpl: FetchLike, conversationId?: string, station?: string): Promise<SkillCatalogView> {
  const query = skillQuery(conversationId, station)
  try {
    const response = await fetchImpl(`${PREFIX}/skills${query === '' ? '' : `?${query}`}`, { cache: 'no-store' })
    if (!response.ok) return EMPTY
    return parseSkillCatalog(await response.json())
  } catch {
    // 网络/解析失败与"不完整"同义：让菜单下次重试，而不是缓存空列表。
    return EMPTY
  }
}

/** 兼容旧调用点：只要清单，不要 `complete`。 */
export async function listSkills(fetchImpl: FetchLike, conversationId?: string, station?: string): Promise<SkillRow[]> {
  return (await fetchSkills(fetchImpl, conversationId, station)).rows
}
