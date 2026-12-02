/**
 * 首页与作品页的状态判定（纯函数）。
 *
 * 首页只有对话，所以状态只剩"离线 / 无模型 / 加载 / 就绪"四种；
 * 作品页的筛选（类型 + 搜索）也在这里算，渲染层不做判断。
 */

import type { ProjectKind, ProjectSummary, StatusView } from '../shared/contract.js'

export type HomeState = 'offline' | 'no-model' | 'loading' | 'ready'

export interface HomeInput {
  online: boolean
  status: StatusView | null
}

/**
 * 解析首页状态：离线优先，其次无模型，其次加载。
 *
 * @param input - 心跳与状态视图。
 */
export function resolveHomeState(input: HomeInput): HomeState {
  if (!input.online) return 'offline'
  if (input.status === null) return 'loading'
  if (input.status.model.current === null) return 'no-model'
  return 'ready'
}

/** 作品页顶部标签到工程类型（`all` 表示不过滤）。 */
export function tabToKind(tab: string): 'all' | ProjectKind {
  return tab === 'ppt' || tab === 'page' || tab === 'card' || tab === 'text' ? tab : 'all'
}

/**
 * 按类型与关键词过滤作品。
 *
 * @param works - 全量列表。
 * @param kind - 类型标签，`all` 不过滤。
 * @param query - 搜索词；空串不过滤。
 */
export function filterWorks(works: readonly ProjectSummary[], kind: 'all' | ProjectKind, query: string): ProjectSummary[] {
  const needle = query.trim().toLowerCase()
  return works.filter(work => {
    if (kind !== 'all' && work.kind !== kind) return false
    if (needle === '') return true
    return work.title.toLowerCase().includes(needle)
  })
}

/** 相对时间：一分钟内"刚刚"，一天内"n 小时前"，其余按日期。 */
export function formatUpdated(at: number, now = Date.now()): string {
  const diff = Math.max(0, now - at)
  const minute = 60_000
  if (diff < minute) return '刚刚'
  const hour = 60 * minute
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  const day = 24 * hour
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  const date = new Date(at)
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`
}
