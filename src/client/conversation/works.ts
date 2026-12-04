/**
 * 作品列表的最小客户端（对话页右侧"作品"面板用）。
 *
 * 只读 `/des-design/api/projects` 的摘要页；点开作品由整页面板负责导航，
 * 对话页不自己拼路由。
 */

import type { FetchLike } from '../types.js'
import { API_PREFIX } from '../../shared/api-paths.js'

const PREFIX = API_PREFIX

/** 作品摘要（只保留面板需要的字段）。 */
export interface WorkSummary {
  id: string
  title: string
  kind: string
  updatedAt: number
  slideCount: number
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** 作品列表客户端。 */
export interface WorksClient {
  list(limit?: number): Promise<WorkSummary[]>
}

/**
 * 创建作品列表客户端。
 *
 * @param deps.fetchImpl - 宿主或测试注入的 fetch。
 */
export function createWorksClient(deps: { fetchImpl: FetchLike }): WorksClient {
  const list = async (limit = 12): Promise<WorkSummary[]> => {
    const response = await deps.fetchImpl(`${PREFIX}/projects?limit=${String(limit)}`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`projects ${response.status}`)
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('projects payload is not ok')
    const data = record(payload.data)
    const items: WorkSummary[] = []
    for (const item of Array.isArray(data.items) ? data.items : []) {
      const row = record(item)
      const id = str(row.id)
      if (id === '') continue
      items.push({
        id,
        title: str(row.title, '未命名作品'),
        kind: str(row.kind),
        updatedAt: num(row.updatedAt),
        slideCount: num(row.slideCount),
      })
    }
    return items
  }
  return { list }
}
