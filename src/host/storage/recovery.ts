/**
 * 启动恢复扫描：以工程目录为准重建索引条目。
 *
 * 进程崩溃或索引写坏时，`projects/<id>/project.json` 仍是事实源；
 * 扫描只补索引，不改工程正文、不覆盖已有 revision。
 */

import { readdir } from 'node:fs/promises'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { join } from 'node:path'

import { readProject } from '../repository/project-repo.js'
import { upsertIndex } from '../repository/index-repo.js'

export interface RecoverReport {
 scanned: number
 indexed: number
 failed: number
}

/** 只认 `des-` 前缀目录；其它条目跳过，避免把缓存目录当工程。 */
async function projectIds(dataDir: string): Promise<string[]> {
 try {
  const rows = await readdir(join(dataDir, 'projects'), { withFileTypes: true })
  return rows.filter(row => row.isDirectory() && PROJECT_ID_PATTERN.test(row.name)).map(row => row.name)
 } catch {
  return []
 }
}

/**
 * 扫描并补齐索引。
 *
 * @param dataDir - 作品根目录。
 */
export async function recoverDataDir(dataDir: string): Promise<RecoverReport> {
 const ids = await projectIds(dataDir)
 const report: RecoverReport = { scanned: ids.length, indexed: 0, failed: 0 }
 for (const id of ids) {
  try {
   const value = await readProject(dataDir, id, 'meta')
   await upsertIndex(dataDir, {
    id: value.meta.id,
    title: value.meta.title,
    kind: value.meta.kind,
    revision: value.meta.revision,
    updatedAt: value.meta.updatedAt,
    slideCount: value.meta.slideCount,
   })
   report.indexed += 1
  } catch {
   report.failed += 1
  }
 }
 return report
}
