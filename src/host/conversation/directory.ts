/**
 * 目录浏览适配（从 rea-mount 拆出）：把宿主的目录读取能力整理成 vendor 的 `DirView`。
 *
 * 规则与上游一致：只列白名单扩展名、单次最多 300 条、每次 fs 调用都带超时；
 * 读不到的单条不阻断整张目录表。
 */

import { readdir, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { ERROR_CODES, ReaError, type DirEntry, type DirView } from '../../vendor/rea/shared/contract.js'
import { validateTargetInput } from '../../vendor/rea/shared/target.js'

/** 单次文件系统调用的超时；超过即视为不可读。 */
export const STAT_TIMEOUT_MS = 3_000

/** 单次列目录的条目上限。 */
const MAX_DIR_ENTRIES = 300

/** REA 文件选择器愿意列出的扩展名（沿用 rea 的集合，不改语义）。 */
const PICKER_EXTENSIONS = new Set([
  '.exe', '.dll', '.sys', '.so', '.dylib', '.bin', '.elf', '.apk', '.jar',
  '.msi', '.js', '.pcap', '.pcapng', '.hex', '.rom',
])

/** 给任意 Promise 加超时；超时抛普通 Error，由调用方翻成 rea 错误码。 */
export async function withTimeout<T>(value: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      value,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** 目录项判定：目录直接收，文件只收白名单扩展名，其它返回 null。 */
async function entryOf(root: string, name: string): Promise<DirEntry | null> {
  const path = join(root, name)
  try {
    const entry = await withTimeout(stat(path), STAT_TIMEOUT_MS)
    if (entry.isDirectory()) return { name, path, isDirectory: true }
    const dot = name.lastIndexOf('.')
    const ext = dot === -1 ? '' : name.slice(dot).toLowerCase()
    return PICKER_EXTENSIONS.has(ext) ? { name, path, isDirectory: false, sizeBytes: entry.size } : null
  } catch {
    // 读不到或超时的单条不阻断整张表。
    return null
  }
}

/** 解析路径的父目录；根路径返回空串。 */
function dirnameOf(path: string): string {
  const index = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'))
  return index <= 0 ? '' : path.slice(0, index)
}

/**
 * 浏览一个目录：校验目标、解析真实路径、按白名单列条目。
 *
 * @param dir - 用户给的目录（可能是相对路径或带 `~`）。
 * @throws `ReaError`：目标非法 / 不存在 / 不是目录。
 */
export async function inspectDirectory(dir: string): Promise<DirView> {
  const target = validateTargetInput(dir)
  if (!target.ok) throw new ReaError(ERROR_CODES.INVALID_TARGET, target.reason)

  let resolved: string
  try {
    resolved = await withTimeout(realpath(target.path), STAT_TIMEOUT_MS)
  } catch {
    throw new ReaError(ERROR_CODES.TARGET_NOT_FOUND, `directory not found: ${dir}`)
  }

  const info = await withTimeout(stat(resolved), STAT_TIMEOUT_MS)
  if (!info.isDirectory()) throw new ReaError(ERROR_CODES.INVALID_TARGET, `not a directory: ${dir}`)

  const names = await withTimeout(readdir(resolved), STAT_TIMEOUT_MS)
  const entries: DirEntry[] = []
  for (const name of names.slice(0, MAX_DIR_ENTRIES)) {
    const entry = await entryOf(resolved, name)
    if (entry !== null) entries.push(entry)
  }

  const parent = dirnameOf(resolved) === '' ? null : dirnameOf(resolved)
  return { dir: resolved, parent, entries, truncated: names.length > MAX_DIR_ENTRIES }
}
