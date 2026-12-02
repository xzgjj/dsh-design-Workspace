/**
 * 旧数据迁移（SPEC-P1 R-04）：只读扫描，不搬移、不改名、不删除用户文件。
 *
 * 来源一：`dsh-ppt` 的 `projects.jsonl`（每行含 path），首次打开时转存为新工程；
 * 来源二：歸藏的 `library.json`，只并入路径引用并保留 skill/theme/column。
 * 迁移结果逐条记录，失败不影响其它条目；已迁移的用 `migration.json` 去重。
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Deck, MigrationEntry, MigrationReport, ProjectKind, Work } from '../../shared/contract.js'
import { readJsonFile, readJsonLines, writeJsonAtomic } from '../storage/atomic.js'
import { mergeLibrary } from '../repository/library-repo.js'
import { createProject } from '../repository/project-repo.js'

interface MigrationState {
  imported: Record<string, string>
}

interface LegacyProjectRow {
  id?: string
  path?: string
  title?: string
  updatedAt?: string
  theme?: string
  slideCount?: number
  revision?: number
  kind?: string
}

const MIGRATION_FILE = 'migration.json'

function asKind(value: unknown): ProjectKind {
  return value === 'page' || value === 'card' || value === 'text' ? value : 'ppt'
}

async function readState(dataDir: string): Promise<MigrationState> {
  const value = await readJsonFile<MigrationState>(join(dataDir, MIGRATION_FILE), { imported: {} })
  return { imported: value?.imported ?? {} }
}

async function readLegacyDeck(row: LegacyProjectRow): Promise<Deck> {
  const raw = JSON.parse(await readFile(row.path as string, 'utf8')) as { title?: unknown; slides?: unknown; theme?: unknown; language?: unknown }
  const slides = Array.isArray(raw.slides) ? raw.slides : []
  if (slides.length === 0) throw new Error('deck 没有 slides')
  return {
    title: text(raw.title, text(row.title, '未命名作品')),
    language: text(raw.language, 'zh-CN'),
    theme: text(raw.theme, text(row.theme, 'default')),
    slides: slides as Deck['slides'],
  }
}

async function migratePptRow(dataDir: string, row: LegacyProjectRow, index: number, state: MigrationState): Promise<MigrationEntry> {
  const sourceId = text(row.id, `row-${index}`)
  if (state.imported[sourceId]) return { id: sourceId, source: 'dsh-ppt', status: 'skipped', message: '已迁移' }
  if (typeof row.path !== 'string' || row.path.trim() === '') return { id: sourceId, source: 'dsh-ppt', status: 'failed', message: '缺少 path' }
  try {
    const deck = await readLegacyDeck(row)
    const project = await createProject({ dataDir, kind: asKind(row.kind), title: deck.title, source: 'import', originId: sourceId, deck })
    state.imported[sourceId] = project.meta.id
    return { id: sourceId, source: 'dsh-ppt', status: 'success', message: `转存为 ${project.meta.id}` }
  } catch (error) {
    return { id: sourceId, source: 'dsh-ppt', status: 'failed', message: error instanceof Error ? error.message : '读取失败' }
  }
}

async function importDshPpt(dataDir: string, dshHome: string, state: MigrationState): Promise<MigrationEntry[]> {
  const source = join(dshHome, 'plugins', 'dsh-ppt', 'projects.jsonl')
  const { rows, badLines } = await readJsonLines<LegacyProjectRow>(source)
  if (rows.length === 0 && badLines === 0) return []
  const entries: MigrationEntry[] = []
  for (const [index, row] of rows.entries()) entries.push(await migratePptRow(dataDir, row, index, state))
  await writeJsonAtomic(join(dataDir, MIGRATION_FILE), { imported: state.imported })
  return entries
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value !== '' ? value : fallback
}

function workKind(value: unknown): Work['kind'] {
  return value === 'image' || value === 'pdf' || value === 'file' ? value : 'html'
}

function attachWorkMeta(work: Work, row: Partial<Work>): Work {
  if (row.theme) work.theme = row.theme
  if (row.column) work.column = row.column
  if (row.note) work.note = row.note
  return work
}

function toWork(row: Partial<Work>, id: string): Work {
  const work: Work = {
    id,
    root: row.root as string,
    entry: row.entry as string,
    files: Array.isArray(row.files) ? row.files : [row.entry as string],
    kind: workKind(row.kind),
    skill: row.skill ?? '',
    title: row.title ?? (row.entry as string),
    createdAt: row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updatedAt ?? new Date().toISOString(),
  }
  return attachWorkMeta(work, row)
}

function planItem(item: unknown, index: number): { entry: MigrationEntry; work?: Work } {
  const row = item as Partial<Work>
  const id = text(row.id, `gz-${index}`)
  if (typeof row.root !== 'string' || typeof row.entry !== 'string') {
    return { entry: { id, source: 'guizang-design', status: 'failed', message: '缺少 root/entry' } }
  }
  return { entry: { id, source: 'guizang-design', status: 'success', message: '已并入作品库' }, work: toWork(row, id) }
}

async function importLibrary(dataDir: string, dshHome: string): Promise<MigrationEntry[]> {
  const source = join(dshHome, 'guizang-design', 'library.json')
  const raw = await readJsonFile<{ items?: unknown[] }>(source, {})
  const items = Array.isArray(raw.items) ? raw.items : []
  if (items.length === 0) return []
  const plans = items.map((item, index) => planItem(item, index))
  const works = plans.flatMap(plan => (plan.work ? [plan.work] : []))
  const entries = plans.map(plan => plan.entry)
  if (works.length > 0) {
    const result = await mergeLibrary(dataDir, works)
    for (const entry of entries) if (entry.status === 'success') entry.message = `新增 ${result.added} / 跳过 ${result.skipped}`
  }
  return entries
}

/**
 * 执行全部迁移。
 *
 * @returns 逐条报告与计数；任一来源缺失返回空条目，不视为失败。
 */
async function collect(entries: MigrationEntry[], id: MigrationEntry['source'], run: () => Promise<MigrationEntry[]>): Promise<void> {
  try {
    entries.push(...await run())
  } catch (error) {
    entries.push({ id, source: id, status: 'failed', message: error instanceof Error ? error.message : '扫描失败' })
  }
}

export async function migrateSources(dataDir: string, dshHome: string): Promise<MigrationReport> {
  const state = await readState(dataDir)
  const entries: MigrationEntry[] = []
  await collect(entries, 'dsh-ppt', () => importDshPpt(dataDir, dshHome, state))
  await collect(entries, 'guizang-design', () => importLibrary(dataDir, dshHome))
  return {
    entries,
    success: entries.filter(item => item.status === 'success').length,
    skipped: entries.filter(item => item.status === 'skipped').length,
    failed: entries.filter(item => item.status === 'failed').length,
  }
}


