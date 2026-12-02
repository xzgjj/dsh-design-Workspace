/**
 * 自有目录清理（SPEC-P1 R-08 / N-12）。
 *
 * 只扫 `$DSH_HOME/des-design` 下的 frames/renders/.history/trash/exports；
 * 先统计字节再删除，返回可审计的报表。任何 readdir 失败都当作空目录。
 */

import { opendir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'

import type { GcReport } from '../../shared/contract.js'

interface SweepOptions {
  root: string
  /** 子目录名；相对工程目录。 */
  dir: string
  /** 最多保留多少个条目；0 表示按时间清。 */
  keep?: number
  /** 超过这个年龄删除。 */
  maxAgeMs?: number
  now?: number
}

async function listEntries(dir: string): Promise<Array<{ path: string; mtimeMs: number; size: number }>> {
  const rows: Array<{ path: string; mtimeMs: number; size: number }> = []
  try {
    for await (const entry of await opendir(dir)) {
      const path = join(dir, entry.name)
      try {
        const info = await stat(path)
        rows.push({ path, mtimeMs: info.mtimeMs, size: info.isDirectory() ? 0 : info.size })
      } catch {
        // 条目刚被别的进程删掉，跳过。
      }
    }
  } catch {
    return rows
  }
  return rows.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

/**
 * 清一个子目录。
 *
 * @returns 删除数量与释放字节。
 */
async function sweep(options: SweepOptions): Promise<{ removed: number; bytes: number }> {
  const rows = await listEntries(join(options.root, options.dir))
  const now = options.now ?? Date.now()
  const keep = options.keep ?? 0
  let removed = 0
  let bytes = 0
  for (const [index, row] of rows.entries()) {
    const tooOld = options.maxAgeMs !== undefined && now - row.mtimeMs > options.maxAgeMs
    const tooMany = index >= keep
    if (!tooOld && !tooMany) continue
    try {
      await rm(row.path, { recursive: true, force: true })
      removed += 1
      bytes += row.size
    } catch {
      // 被占用（Windows 常见）时保留到下次，不中断整轮清理。
    }
  }
  return { removed, bytes }
}

/**
 * 全量清理；每次打开数据目录与 CLI `gc` 共用。
 *
 * @param dataDir - `$DSH_HOME/des-design`。
 */
export async function gcDataDir(dataDir: string, now = Date.now()): Promise<GcReport> {
  const groups: Record<string, number> = { frames: 0, renders: 0, history: 0, trash: 0, exports: 0 }
  let bytesFreed = 0
  let removed = 0
  const projectsDir = join(dataDir, 'projects')
  let projectDirs: string[] = []
  try {
    for await (const entry of await opendir(projectsDir)) {
      if (entry.isDirectory()) projectDirs.push(join(projectsDir, entry.name))
    }
  } catch {
    projectDirs = []
  }
  for (const projectDir of projectDirs) {
    const jobs = [
      ['frames', await sweep({ root: projectDir, dir: 'frames', maxAgeMs: 24 * 60 * 60 * 1000, now })],
      ['renders', await sweep({ root: projectDir, dir: 'renders', keep: 3, now })],
      ['history', await sweep({ root: projectDir, dir: '.history', keep: 20, now })],
      ['exports', await sweep({ root: projectDir, dir: 'exports', keep: 10, now })],
    ] as const
    for (const [name, result] of jobs) {
      groups[name] = (groups[name] ?? 0) + result.removed
      removed += result.removed
      bytesFreed += result.bytes
    }
  }
  const trash = await sweep({ root: dataDir, dir: 'trash', maxAgeMs: 30 * 24 * 60 * 60 * 1000, now })
  groups.trash = trash.removed
  removed += trash.removed
  bytesFreed += trash.bytes
  return { removed, bytesFreed, groups }
}


