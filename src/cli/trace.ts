/**
 * `des-design trace` 子命令（P13-2）。
 *
 * 只读本机 JSONL：`tail` 看最近事件，`stats` 看聚合，`export` 落一份 JSON。
 * 参数解析与文件读写都放在这里，`cli/index.ts` 只负责分发，避免主入口继续膨胀。
 */

import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import { isTraceKind, TraceStore } from '../host/trace/store.js'

/** 支持的子命令。 */
export const TRACE_COMMANDS = ['tail', 'stats', 'export'] as const
export type TraceCommand = (typeof TRACE_COMMANDS)[number]

/** 解析后的调用参数。 */
export interface TraceOptions {
  command: TraceCommand
  dataDir: string
  since?: number
  kind?: 'model' | 'artifact'
  limit?: number
  days?: number
  out?: string
}

/** `--since` 同时接受毫秒与 ISO 日期；非法值返回 undefined。 */
export function parseSince(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined
  const asNumber = Number(raw)
  if (Number.isFinite(asNumber) && asNumber >= 0) return asNumber
  const parsed = Date.parse(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** 收敛正整数参数；非法值返回 undefined。 */
function positive(raw: string | undefined): number | undefined {
  const value = Number(raw ?? '')
  return Number.isInteger(value) && value > 0 ? value : undefined
}

/**
 * 解析 `trace` 后面的参数。
 *
 * @param argv - `trace` 之后的原始参数（不含 `trace` 本身）。
 * @param fallbackDataDir - 未给 `--data-dir` 时的默认数据根。
 */
export function parseTraceArgs(argv: string[], fallbackDataDir: string): TraceOptions {
  const command = (argv[0] !== undefined && !argv[0].startsWith('-') ? argv[0] : 'tail') as TraceCommand
  const flags = new Map<string, string>()
  for (let index = command === argv[0] ? 1 : 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === undefined || !token.startsWith('--')) continue
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags.set(token.slice(2), next)
      index += 1
    } else {
      flags.set(token.slice(2), '')
    }
  }
  const kind = flags.get('kind')
  return {
    command,
    dataDir: resolve(flags.get('data-dir') ?? fallbackDataDir),
    since: parseSince(flags.get('since')),
    kind: isTraceKind(kind) ? kind : undefined,
    limit: positive(flags.get('limit')),
    days: positive(flags.get('days')),
    out: flags.get('out'),
  }
}

/** 按参数读事件并输出；返回进程退出码。 */
async function tail(options: TraceOptions, store: TraceStore): Promise<number> {
  const result = await store.read({ since: options.since, kind: options.kind, limit: options.limit ?? 50 })
  console.log(JSON.stringify({ ok: true, data: result }, null, 2)) // ci-allow: CLI 输出边界
  return 0
}

/** 按 `--days` 聚合输出。 */
async function stats(options: TraceOptions, store: TraceStore): Promise<number> {
  console.log(JSON.stringify({ ok: true, data: await store.stats(options.days) }, null, 2)) // ci-allow: CLI 输出边界
  return 0
}

/** 导出为单个 JSON 文件；缺 `--out` 时落到当前目录。 */
async function exportEvents(options: TraceOptions, store: TraceStore): Promise<number> {
  const out = resolve(options.out ?? `trace-export-${Date.now()}.json`)
  const result = await store.read({ since: options.since, kind: options.kind, limit: options.limit ?? 5000 })
  await writeFile(out, `${JSON.stringify({ exportedAt: Date.now(), ...result }, null, 2)}\n`, 'utf8')
  console.log(JSON.stringify({ ok: true, data: { out, total: result.total } }, null, 2)) // ci-allow: CLI 输出边界
  return 0
}

/**
 * 跑一条 trace 子命令。
 *
 * @param argv - `trace` 之后的参数。
 * @param fallbackDataDir - 默认数据根。
 */
export async function runTrace(argv: string[], fallbackDataDir: string): Promise<number> {
  const options = parseTraceArgs(argv, fallbackDataDir)
  if (!TRACE_COMMANDS.includes(options.command)) {
    console.error(`未知子命令：${options.command}；可用：${TRACE_COMMANDS.join(' / ')}`) // ci-allow: CLI 错误输出
    return 2
  }
  const store = new TraceStore(join(options.dataDir, 'trace'))
  if (options.command === 'stats') return stats(options, store)
  if (options.command === 'export') return exportEvents(options, store)
  return tail(options, store)
}
