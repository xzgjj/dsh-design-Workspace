/**
 * 调用记录（call log）。
 *
 * 与模型看到的回执是同一份事实：一次调用写一条，界面「调用记录」按时间读回来。
 * 落盘沿用追踪那套口径（按天 JSONL、按天与容量修剪），但事件形状独立，
 * 不塞进 `trace` 的 `kind` 里——追踪的语义不该被桥稀释。
 */

import { appendFile, mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import type { BridgeCallView } from '../../shared/bridge.js'

const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/
/** 单次读取上限：一条 `limit=999999` 不能把整月日志读进内存。 */
const MAX_READ = 5000
/** 容量上限；超出后从最旧的一天开始删。 */
const MAX_BYTES = 8 * 1024 * 1024

const SECRET_KEY = /(api[_-]?key|token|secret|password|authorization|cookie)/i
const MAX_STRING = 200
const MAX_ARRAY = 20
const MAX_DEPTH = 4

function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10)
}

/**
 * 脱敏：密钥类键值一律 `"***"`；长字符串截断、长数组截半。
 *
 * 只为"能定位问题"服务，不追求还原现场——日志里不该出现密钥与整段正文。
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[深度截断]'
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value
  if (Array.isArray(value)) return value.slice(0, MAX_ARRAY).map(item => redact(item, depth + 1))
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY.test(key) ? '***' : redact(item, depth + 1)
    }
    return out
  }
  return String(value)
}

/**
 * 调用记录存储。
 *
 * @param dir - `<dataDir>/bridge/calls`。
 */
export class BridgeLog {
  constructor(private readonly dir: string) {}

  /** 某天对应的文件。 */
  fileFor(at: number): string {
    return join(this.dir, `${dayOf(at)}.jsonl`)
  }

  /** 追加一条；失败只影响记录，不影响调用结果（调用方负责吞错）。 */
  async append(entry: BridgeCallView): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    await appendFile(this.fileFor(entry.at), `${JSON.stringify(entry)}\n`, 'utf8')
  }

  /** 读最近若干条（升序返回，便于界面按时间贴）。 */
  async read(limit = 50): Promise<{ items: BridgeCallView[]; total: number }> {
    const cap = Math.min(Math.max(Math.round(limit), 1), 200)
    let names: string[] = []
    try {
      names = (await readdir(this.dir)).filter(name => DAY_FILE.test(name)).sort()
    } catch {
      // 目录不存在 = 还没有记录，是正常状态。
      return { items: [], total: 0 }
    }
    const items: BridgeCallView[] = []
    let total = 0
    for (const name of names) {
      const text = await readFile(join(this.dir, name), 'utf8').catch(() => '')
      for (const line of text.split(/\r?\n/)) {
        if (line.trim() === '') continue
        try {
          const parsed = JSON.parse(line) as BridgeCallView
          if (typeof parsed.at !== 'number' || typeof parsed.tool !== 'string') continue
          total += 1
          items.push(parsed)
          if (items.length > MAX_READ) items.shift()
        } catch {
          // 坏行跳过：一条脏数据不该让整页记录打不开。
        }
      }
    }
    items.sort((left, right) => left.at - right.at)
    return { items: items.slice(-cap), total }
  }

  /** 按天与容量修剪；返回删除的文件数与释放字节。 */
  async prune(days = 7, now = Date.now()): Promise<{ removed: number; bytesFreed: number }> {
    const cutoff = dayOf(now - Math.max(days, 1) * 24 * 60 * 60 * 1000)
    let removed = 0
    let bytesFreed = 0
    const survivors: Array<{ name: string; at: number; size: number }> = []
    let names: string[] = []
    try {
      names = (await readdir(this.dir)).filter(name => DAY_FILE.test(name)).sort()
    } catch {
      return { removed: 0, bytesFreed: 0 }
    }
    for (const name of names) {
      const path = join(this.dir, name)
      const size = await stat(path).then(info => info.size).catch(() => 0)
      const day = DAY_FILE.exec(name)?.[1] ?? ''
      if (day < cutoff) {
        await rm(path, { force: true })
        removed += 1
        bytesFreed += size
        continue
      }
      survivors.push({ name, at: Date.parse(`${day}T00:00:00.000Z`), size })
    }
    let total = survivors.reduce((sum, item) => sum + item.size, 0)
    for (const item of survivors) {
      if (total <= MAX_BYTES) break
      await rm(join(this.dir, item.name), { force: true })
      total -= item.size
      removed += 1
      bytesFreed += item.size
    }
    return { removed, bytesFreed }
  }

  /** 清空全部记录（界面「清空记录」用；需二次确认）。 */
  async clear(): Promise<{ removed: number }> {
    let names: string[] = []
    try {
      names = (await readdir(this.dir)).filter(name => DAY_FILE.test(name))
    } catch {
      return { removed: 0 }
    }
    for (const name of names) await rm(join(this.dir, name), { force: true })
    return { removed: names.length }
  }
}
