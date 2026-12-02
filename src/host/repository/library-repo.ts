/**
 * 作品库仓储（`library.json`）：只存路径引用，不复制文件。
 *
 * 读取时逐条校验 `entry` 是否存在，缺失标 `missing=true`，卡片盖灰；
 * relink 只更新 root/entry，不动原文件。
 */

import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

import type { Work } from '../../shared/contract.js'
import { readJsonFile, writeJsonAtomic } from '../storage/atomic.js'
import { LOCKS } from '../storage/lock.js'
import { isSafeRelativePath } from '../storage/paths.js'

const SCHEMA = 1
const LIBRARY_FILE = 'library.json'

interface LibraryFile {
  schema: number
  items: Work[]
}

function libraryPath(dataDir: string): string {
  return join(dataDir, LIBRARY_FILE)
}

async function readLibrary(dataDir: string): Promise<LibraryFile> {
  const value = await readJsonFile<LibraryFile>(libraryPath(dataDir), { schema: SCHEMA, items: [] })
  return { schema: SCHEMA, items: Array.isArray(value.items) ? value.items.filter(isWork) : [] }
}

function isWork(value: unknown): value is Work {
  const row = value as Work
  return typeof row?.id === 'string' && typeof row?.root === 'string' && typeof row?.entry === 'string'
}

/** 校验登记路径：root 必须绝对且不是 UNC/设备路径，entry 必须是安全相对路径。 */
function validateWorkPath(root: string, entry: string): void {
  if (!isAbsolute(root) || root.startsWith('\\\\') || root.startsWith('//')) throw new Error('BAD_REQUEST:作品根必须是本地绝对路径')
  if (root.startsWith('\\\\?\\') || root.startsWith('//./')) throw new Error('BAD_REQUEST:不接受设备路径')
  if (!isSafeRelativePath(entry)) throw new Error('BAD_REQUEST:入口必须是库内相对路径')
}

async function withMissing(dataDir: string, work: Work): Promise<Work> {
  try {
    await stat(join(work.root, work.entry))
    return { ...work, missing: false }
  } catch {
    return { ...work, missing: true }
  }
}

/** 列出作品库；`missing` 实时计算，不写回文件。 */
export async function listLibrary(dataDir: string): Promise<Work[]> {
  const library = await readLibrary(dataDir)
  return Promise.all(library.items.map(item => withMissing(dataDir, item)))
}

function workIdentity(input: Partial<Work> & Pick<Work, 'root' | 'entry'>, now: string): Pick<Work, 'id' | 'root' | 'entry' | 'createdAt' | 'updatedAt'> {
  return {
    id: input.id ?? `w-${randomUUID().replace(/-/g, '').slice(0, 8)}`,
    root: input.root,
    entry: input.entry,
    createdAt: input.createdAt ?? now,
    updatedAt: now,
  }
}

function workDescriptor(input: Partial<Work> & Pick<Work, 'root' | 'entry'>): Pick<Work, 'files' | 'kind' | 'skill' | 'title'> {
  return {
    files: input.files ?? [input.entry],
    kind: input.kind ?? 'html',
    skill: input.skill ?? '',
    title: input.title ?? input.entry,
  }
}

function baseWork(input: Partial<Work> & Pick<Work, 'root' | 'entry'>, now: string): Work {
  return { ...workIdentity(input, now), ...workDescriptor(input) }
}

function attachOptional(work: Work, input: Partial<Work>): void {
  for (const key of ['theme', 'column', 'note', 'thumb'] as const) {
    const value = input[key]
    if (typeof value === 'string' && value !== '') work[key] = value
  }
}

function buildWork(input: Partial<Work> & Pick<Work, 'root' | 'entry'>, now: string): Work {
  const work = baseWork(input, now)
  attachOptional(work, input)
  return work
}

/**
 * 登记一件作品。
 *
 * @param input - 至少含 root/entry/kind/title/skill；`id` 缺省生成。
 */
export async function addLibraryItem(dataDir: string, input: Partial<Work> & Pick<Work, 'root' | 'entry'>): Promise<Work> {
  validateWorkPath(input.root, input.entry)
  const work = buildWork(input, new Date().toISOString())
  await LOCKS.run('library', async () => {
    const library = await readLibrary(dataDir)
    const rows = [work, ...library.items.filter(item => item.id !== work.id)]
    await writeJsonAtomic(libraryPath(dataDir), { schema: SCHEMA, items: rows })
  })
  return withMissing(dataDir, work)
}

/** 移出作品库（只删索引，不碰原文件）。 */
export async function removeLibraryItem(dataDir: string, id: string): Promise<void> {
  await LOCKS.run('library', async () => {
    const library = await readLibrary(dataDir)
    if (!library.items.some(item => item.id === id)) throw new Error('NOT_FOUND:作品不在库中')
    await writeJsonAtomic(libraryPath(dataDir), { schema: SCHEMA, items: library.items.filter(item => item.id !== id) })
  })
}

/** 重新定位：更新 root/entry 并重算 missing。 */
export async function relinkLibraryItem(dataDir: string, id: string, root: string, entry: string): Promise<Work> {
  validateWorkPath(root, entry)
  return LOCKS.run('library', async () => {
    const library = await readLibrary(dataDir)
    const current = library.items.find(item => item.id === id)
    if (!current) throw new Error('NOT_FOUND:作品不在库中')
    const next: Work = { ...current, root, entry, updatedAt: new Date().toISOString() }
    await writeJsonAtomic(libraryPath(dataDir), { schema: SCHEMA, items: library.items.map(item => (item.id === id ? next : item)) })
    return withMissing(dataDir, next)
  })
}

/** 批量并入（迁移用）；已存在的 id 跳过，返回新增数。 */
export async function mergeLibrary(dataDir: string, works: Work[]): Promise<{ added: number; skipped: number }> {
  return LOCKS.run('library', async () => {
    const library = await readLibrary(dataDir)
    const ids = new Set(library.items.map(item => item.id))
    const fresh = works.filter(work => !ids.has(work.id))
    if (fresh.length === 0) return { added: 0, skipped: works.length }
    await writeJsonAtomic(libraryPath(dataDir), { schema: SCHEMA, items: [...fresh, ...library.items] })
    return { added: fresh.length, skipped: works.length - fresh.length }
  })
}


