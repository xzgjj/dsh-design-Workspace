/**
 * 对话页共用的格式化：时钟、耗时、token 与底部运行摘要。
 *
 * 全部是纯函数；宿主 `stats` 给什么就显示什么，不做估算。
 */

import type { StatsView } from '../../shared/chat-view.js'
import type { Translate } from '../types.js'

/** 本地时间 `HH:mm`；`at <= 0` 返回空串。 */
export function clockOf(at: number): string {
  if (at <= 0) return ''
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 耗时：毫秒 / 秒 / 分秒。 */
export function formatElapsed(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

/** token 数：k / M 缩写。 */
export function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}

/** 缓存命中率；输入与缓存都为 0 时给 0。 */
export function cachePercent(stats: StatsView): number {
  const total = stats.inputTokens + stats.cacheReadTokens
  return total === 0 ? 0 : Math.round((stats.cacheReadTokens / total) * 100)
}

/** 底部运行摘要：与宿主 `stats` 同源。 */
export function statsLine(t: Translate, stats: StatsView | null): string {
  if (stats === null) return t('chat.run.empty')
  const total = stats.inputTokens + stats.cacheReadTokens + stats.outputTokens
  return `${stats.turns} ${t('chat.run.turns')} · ${stats.steps} ${t('chat.run.steps')} · `
    + `${stats.tokensPerSecond.toFixed(0)} tok/s · ${formatTokens(total)} tok · `
    + `${t('chat.run.cache')} ${cachePercent(stats)}%`
    + (stats.contextPercent === null ? '' : ` · ${stats.contextPercent}%`)
}
