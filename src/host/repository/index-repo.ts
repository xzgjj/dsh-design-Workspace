/**
 * 工程索引（`index.json`）：只放列表字段，不放正文；单写队列 + 原子改名。
 *
 * 列表走索引，不扫目录；损坏时返回空索引并在页面显示 0 条，不阻塞其它接口。
 */

import { join } from 'node:path'

import type { ProjectKind, ProjectSummary } from '../../shared/contract.js'
import { readJsonFile, writeJsonAtomic } from '../storage/atomic.js'
import { LOCKS } from '../storage/lock.js'

const SCHEMA = 1
const INDEX_FILE = 'index.json'
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 200

interface IndexFile {
  schema: number
  projects: ProjectSummary[]
}

function indexPath(dataDir: string): string {
  return join(dataDir, INDEX_FILE)
}

async function readIndex(dataDir: string): Promise<IndexFile> {
  const value = await readJsonFile<IndexFile>(indexPath(dataDir), { schema: SCHEMA, projects: [] })
  if (!Array.isArray(value.projects)) return { schema: SCHEMA, projects: [] }
  return { schema: SCHEMA, projects: value.projects.filter(isSummary) }
}

function isSummary(value: unknown): value is ProjectSummary {
  const row = value as ProjectSummary
  return typeof row?.id === 'string' && typeof row?.title === 'string' && typeof row?.revision === 'number'
}

/** 新增或更新一条索引；同 id 覆盖。 */
export async function upsertIndex(dataDir: string, summary: ProjectSummary): Promise<void> {
  await LOCKS.run('index', async () => {
    const index = await readIndex(dataDir)
    const rest = index.projects.filter(item => item.id !== summary.id)
    await writeJsonAtomic(indexPath(dataDir), { schema: SCHEMA, projects: [summary, ...rest] })
  })
}

/** 从索引移除（软删或迁移失败）。 */
export async function removeIndex(dataDir: string, id: string): Promise<void> {
  await LOCKS.run('index', async () => {
    const index = await readIndex(dataDir)
    await writeJsonAtomic(indexPath(dataDir), { schema: SCHEMA, projects: index.projects.filter(item => item.id !== id) })
  })
}

/** 排序：更新时间倒序，再按 id，保证分页稳定。 */
function compare(a: ProjectSummary, b: ProjectSummary): number {
  return b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)
}

/**
 * 读索引并按类型/关键词/游标分页。
 *
 * @param options - `kind` 精确匹配，`q` 匹配标题（大小写不敏感）。
 */
export async function listIndex(options: {
  dataDir: string
  kind?: ProjectKind
  q?: string
  cursor?: string | null
  limit?: number
}): Promise<{ items: ProjectSummary[]; nextCursor: string | null }> {
  const index = await readIndex(options.dataDir)
  const limit = Math.min(Math.max(options.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)
  const offset = Math.max(Number.parseInt(options.cursor ?? '0', 10) || 0, 0)
  const query = (options.q ?? '').trim().toLowerCase()
  const rows = index.projects
    .filter(item => (options.kind ? item.kind === options.kind : true))
    .filter(item => (query === '' ? true : item.title.toLowerCase().includes(query)))
    .sort(compare)
  const page = rows.slice(offset, offset + limit)
  const next = offset + page.length < rows.length ? String(offset + page.length) : null
  return { items: page, nextCursor: next }
}

/** 索引条目数；CLI 与规模阈值检查用。 */
export async function countIndex(dataDir: string): Promise<number> {
  return (await readIndex(dataDir)).projects.length
}
