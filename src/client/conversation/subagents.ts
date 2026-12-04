/**
 * 子代理客户端（统计页/对话页的"子代理"栏）。
 *
 * 宿主没挂子代理服务时 `supported:false`，界面显式说明"本机未启用"，
 * 不伪造空成功；取消按 session id 走 `/subagents/cancel`。
 */

import type { FetchLike } from '../types.js'
import { REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

/** 一个子代理节点。 */
export interface SubagentRow {
  id: string
  name: string
  description: string | null
  status: 'running' | 'inactive' | 'diagnostic'
  depth: number
  hasChildren: boolean
}

/** 子代理列表视图。 */
export interface SubagentList {
  supported: boolean
  rows: SubagentRow[]
  maxDepth: number
  maxParallel: number
  reason: string | null
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export async function listSubagents(fetchImpl: FetchLike, conversationId: string): Promise<SubagentList> {
  const query = conversationId === '' ? '' : `?conversationId=${encodeURIComponent(conversationId)}`
  try {
    const response = await fetchImpl(`${PREFIX}/subagents${query}`, { cache: 'no-store' })
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
      return { supported: false, rows: [], maxDepth: 0, maxParallel: 0, reason: body?.error?.message ?? `HTTP ${response.status}` }
    }
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('subagents payload is not ok')
    const data = record(payload.data)
    const rows: SubagentRow[] = []
    for (const item of Array.isArray(data.subagents) ? data.subagents : []) {
      const row = record(item)
      const id = str(row.id)
      if (id === '') continue
      const status = row.status === 'running' || row.status === 'diagnostic' ? row.status : 'inactive'
      rows.push({
        id,
        name: str(row.name, id),
        description: typeof row.description === 'string' ? row.description : null,
        status,
        depth: num(row.depth, 1),
        hasChildren: row.hasChildren === true,
      })
    }
    return {
      supported: data.supported === true,
      rows,
      maxDepth: num(data.maxDepth),
      maxParallel: num(data.maxParallel),
      reason: typeof data.reason === 'string' ? data.reason : null,
    }
  } catch (error) {
    // 子代理栏是增强视图：读不到就说明原因，不影响对话。
    return { supported: false, rows: [], maxDepth: 0, maxParallel: 0, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** 中止一个子代理；返回宿主是否受理。 */
export async function cancelSubagent(fetchImpl: FetchLike, sessionId: string): Promise<boolean> {
  try {
    const response = await fetchImpl(`${PREFIX}/subagents/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: sessionId }),
    })
    if (!response.ok) return false
    const payload = (await response.json()) as { ok?: boolean } | null
    return payload?.ok === true
  } catch {
    return false
  }
}
