/**
 * 追踪落盘（P13-2）：`<dataDir>/trace/YYYY-MM-DD.jsonl`，按天滚动。
 *
 * 保留策略：默认 7 天、64 MiB；先按天删，超容量再删最旧。写失败只影响追踪，
 * 绝不影响业务——调用方（recorder）负责吞掉写错误并计数。
 */

import { appendFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import {
  TRACE_KINDS,
  type TraceEvent,
  type TraceKind,
  type TraceQuery,
  type TraceResult,
  type TraceStatRow,
} from '../../shared/trace.js'

/** 单次读取的硬上限，避免一条 `limit=999999` 把整月日志读进内存。 */
const MAX_READ_EVENTS = 5_000
/** 默认保留天数。 */
export const TRACE_RETENTION_DAYS = 7
/** 默认容量上限。 */
export const TRACE_MAX_BYTES = 64 * 1024 * 1024

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/

/** 某时刻所属的 UTC 日期，与文件名一致。 */
export function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10)
}

/** 判断字符串是否是允许的事件种类。 */
export function isTraceKind(value: unknown): value is TraceKind {
  return typeof value === 'string' && (TRACE_KINDS as readonly string[]).includes(value)
}

/** 解析一行 JSONL；坏行返回 null，不阻断整份读取。 */
function parseLine(line: string): TraceEvent | null {
  if (line.trim() === '') return null
  try {
    const value = JSON.parse(line) as TraceEvent
    return isTraceKind(value.kind) && typeof value.at === 'number' && typeof value.name === 'string' ? value : null
  } catch {
    return null
  }
}

/** 升序百分位；空数组返回 null。 */
export function percentile(values: number[], ratio: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((left, right) => left - right)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1))
  return sorted[index] ?? null
}

/** 按 `kind + name` 聚合次数、失败数与耗时百分位。 */
export function aggregate(events: TraceEvent[]): TraceStatRow[] {
  const groups = new Map<string, { kind: TraceKind; name: string; durations: number[]; count: number; errorCount: number }>()
  for (const event of events) {
    const key = `${event.kind}:${event.name}`
    const group = groups.get(key) ?? { kind: event.kind, name: event.name, durations: [], count: 0, errorCount: 0 }
    group.count += 1
    if (typeof event.durationMs === 'number') group.durations.push(event.durationMs)
    if (event.status === 'error') group.errorCount += 1
    groups.set(key, group)
  }
  return [...groups.values()].map(group => ({
    kind: group.kind,
    name: group.name,
    count: group.count,
    errorCount: group.errorCount,
    p50Ms: percentile(group.durations, 0.5),
    p95Ms: percentile(group.durations, 0.95),
  }))
}

/** 追踪文件存储；所有方法都可注入目录，便于单测。 */
export class TraceStore {
  constructor(private readonly dir: string) {}

  /** 当天文件路径。 */
  fileFor(at: number): string {
    return join(this.dir, `${dayOf(at)}.jsonl`)
  }

  /** 追加一条事件；目录按需创建。 */
  async append(event: TraceEvent): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    await appendFile(this.fileFor(event.at), `${JSON.stringify(event)}\n`, 'utf8')
  }

  /** 列出已存在的日期文件（升序）。 */
  async files(): Promise<string[]> {
    try {
      const names = await readdir(this.dir)
      return names.filter(name => DAY_FILE.test(name)).sort()
    } catch {
      // 目录不存在 = 还没有任何事件，这是正常状态。
      return []
    }
  }

  /** 读事件：按时间升序，支持 since / kind / limit。 */
  async read(query: TraceQuery = {}): Promise<TraceResult> {
    const since = typeof query.since === 'number' && Number.isFinite(query.since) ? query.since : 0
    const limit = Math.min(Math.max(query.limit ?? 200, 1), MAX_READ_EVENTS)
    const events: TraceEvent[] = []
    let total = 0
    for (const name of await this.files()) {
      const text = await readFile(join(this.dir, name), 'utf8').catch(() => '')
      for (const line of text.split(/\r?\n/)) {
        const event = parseLine(line)
        if (event === null || event.at < since) continue
        if (query.kind !== undefined && event.kind !== query.kind) continue
        total += 1
        events.push(event)
        if (events.length > MAX_READ_EVENTS) events.shift()
      }
    }
    events.sort((left, right) => left.at - right.at)
    return { events: events.slice(-limit), total: Math.min(total, MAX_READ_EVENTS) }
  }

  /** 按 kind/name 聚合；`days` 控制回看窗口。 */
  async stats(days = TRACE_RETENTION_DAYS): Promise<TraceStatRow[]> {
    const since = Date.now() - Math.max(days, 1) * 24 * 60 * 60 * 1000
    const { events } = await this.read({ since, limit: MAX_READ_EVENTS })
    return aggregate(events)
  }

  /**
   * 按天与容量双重修剪。
   *
   * @returns 删除的文件数与释放的字节数。
   */
  async prune(options: { days?: number; maxBytes?: number; now?: number } = {}): Promise<{ removed: number; bytesFreed: number }> {
    const days = options.days ?? TRACE_RETENTION_DAYS
    const maxBytes = options.maxBytes ?? TRACE_MAX_BYTES
    const now = options.now ?? Date.now()
    const cutoff = new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    let removed = 0
    let bytesFreed = 0
    const survivors: Array<{ name: string; size: number; at: number }> = []
    for (const name of await this.files()) {
      const day = DAY_FILE.exec(name)?.[1] ?? ''
      const path = join(this.dir, name)
      const size = await stat(path).then(info => info.size).catch(() => 0)
      if (day < cutoff) {
        await rm(path, { force: true })
        removed += 1
        bytesFreed += size
        continue
      }
      survivors.push({ name, size, at: Date.parse(`${day}T00:00:00.000Z`) })
    }
    let total = survivors.reduce((sum, item) => sum + item.size, 0)
    for (const item of survivors) {
      if (total <= maxBytes) break
      await rm(join(this.dir, item.name), { force: true })
      total -= item.size
      removed += 1
      bytesFreed += item.size
    }
    return { removed, bytesFreed }
  }
}
