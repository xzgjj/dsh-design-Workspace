/**
 * 工程仓储：唯一碰 `projects/<id>/` 的地方。
 *
 * 写事务顺序固定为 快照 → 追加 ops.jsonl → 原子写 project.json → 更新索引；
 * 主文件只经 `writeFileAtomic`，revision 只在这里递增（SPEC-P1 R-01/02/07）。
 */

import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

import type { Actor, Aspect, Deck, HistoryEntry, Op, Project, ProjectKind, ProjectMeta, ProjectSource, ProjectSummary, Slide, StationPayload } from '../../shared/contract.js'
import { applyOps } from '../../shared/ops-apply.js'
import { DesDesignError } from '../errors.js'
import { appendJsonLine, readJsonFile, readJsonLines, writeFileAtomic, writeJsonAtomic } from '../storage/atomic.js'
import { LOCKS } from '../storage/lock.js'
import { projectPath, resolveInside } from '../storage/paths.js'
import { removeIndex, upsertIndex } from './index-repo.js'

const SCHEMA = 1
const DEFAULT_ASPECT = { ppt: '16:9', page: '16:9', card: '4:5', text: '1:1' } as const
const LAYOUT = { ppt: 'cover', page: 'hero', card: 'card', text: 'body' } as const

interface ProjectFile {
  schema: number
  meta: ProjectMeta
  deck: Deck
  assets?: string[]
  warnings?: string[]
  payload?: StationPayload
}

interface LogRow {
  at: number
  actor: Actor
  baseRevision: number
  revision: number
  ops: Op[]
  kind?: HistoryEntry['kind']
}

function newId(): string {
  return `des-${randomUUID().replace(/-/g, '').slice(0, 8)}`
}

function newSlide(kind: ProjectKind, title: string): Slide {
  return { id: 's1', layout: LAYOUT[kind], title }
}

function blankDeck(kind: ProjectKind, title: string): Deck {
  return { title, language: 'zh-CN', theme: 'default', slides: [newSlide(kind, title)], revision: 1, aspect: DEFAULT_ASPECT[kind] }
}

function summarize(meta: ProjectMeta): ProjectSummary {
  const row: ProjectSummary = {
    id: meta.id,
    title: meta.title,
    kind: meta.kind,
    revision: meta.revision,
    updatedAt: meta.updatedAt,
    slideCount: meta.slideCount,
  }
  if (meta.thumbnail !== undefined) row.thumbnail = meta.thumbnail
  return row
}

/** 工程目录（已做越界校验）；导出/缓存等子系统只经这里拿路径。 */
export function projectDirectory(dataDir: string, id: string): string {
  return projectPath(dataDir, id)
}

async function readProjectFile(dataDir: string, id: string): Promise<ProjectFile> {
  const path = resolveInside(projectPath(dataDir, id), 'project.json')
  try {
    const value = JSON.parse(await readFile(path, 'utf8')) as ProjectFile
    if (value.schema !== SCHEMA || typeof value.meta?.revision !== 'number') throw new Error('bad schema')
    return value
  } catch (error) {
    // 只有"文件确实不存在"才是 404；权限、磁盘、坏 JSON 都是服务端问题，不能伪装成找不到。
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`PROJECT_NOT_FOUND:${id}`)
    throw new DesDesignError('INTERNAL', '工程文件损坏或无法读取', { cause: error })
  }
}

function pathOf(dataDir: string, id: string, ...parts: string[]): string {
  return resolveInside(projectPath(dataDir, id), ...parts)
}

async function writeProjectFile(dataDir: string, id: string, value: ProjectFile): Promise<void> {
  await writeJsonAtomic(pathOf(dataDir, id, 'project.json'), value)
}

async function snapshot(dataDir: string, value: ProjectFile): Promise<void> {
  await writeJsonAtomic(pathOf(dataDir, value.meta.id, '.history', `r${value.meta.revision}.json`), value)
}

async function setIndex(dataDir: string, meta: ProjectMeta): Promise<void> {
  await upsertIndex(dataDir, summarize(meta))
}

function aspectOfProject(options: { deck?: Deck; payload?: StationPayload; kind: ProjectKind }): Aspect {
 if (options.deck?.aspect !== undefined) return options.deck.aspect
 if (options.payload?.kind === 'card') {
  const aspect = options.payload.cards.aspect
  return aspect === '1:1' ? '1:1' : aspect === '3:4' ? '4:5' : '16:9'
 }
 return DEFAULT_ASPECT[options.kind]
}

/** 新建空白工程；不跑生成，返回完整工程。 */
export async function createProject(options: {
  dataDir: string
  kind: ProjectKind
  title: string
  source?: ProjectSource
  originId?: string
  deck?: Deck
  payload?: StationPayload
  now?: number
  /** 新建工程落点根目录；省略或与 dataDir 相同走默认目录。 */
  storageRoot?: string
}): Promise<Project> {
  const customRoot = options.storageRoot?.trim()
  const storageRoot = customRoot === undefined || customRoot === '' || resolve(customRoot) === resolve(options.dataDir)
    ? null
    : resolve(customRoot)
  let id = newId()
  while (existsSync(projectPath(options.dataDir, id)) || (storageRoot !== null && existsSync(join(storageRoot, 'projects', id)))) id = newId()
  const now = options.now ?? Date.now()
  const title = options.title.trim() === '' ? '未命名作品' : options.title.trim()
  const meta: ProjectMeta = {
    id,
    kind: options.kind,
    title,
    aspect: aspectOfProject(options),
    themeId: 'default',
    masterId: 'default',
    brandLocked: false,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    slideCount: 1,
    source: options.source ?? 'blank',
  }
  if (options.originId !== undefined) meta.originId = options.originId
  const deck = { ...(options.deck ?? blankDeck(options.kind, title)), title }
  meta.slideCount = deck.slides.length
  const value: ProjectFile = { schema: SCHEMA, meta, deck: { ...deck, revision: 1 }, assets: [], warnings: [], ...(options.payload === undefined ? {} : { payload: options.payload }) }
  // 自定义保存根：先在默认数据目录留一个指针，再写到用户选的根；后续读写都从指针解析。
  if (storageRoot !== null) {
    const markerDir = join(options.dataDir, 'projects', id)
    await mkdir(markerDir, { recursive: true })
    await writeFile(join(markerDir, '.root'), storageRoot, 'utf8')
  }
  await mkdir(projectPath(options.dataDir, id), { recursive: true })
  await writeFileAtomic(pathOf(options.dataDir, id, 'ops.jsonl'), '')
  await snapshot(options.dataDir, value)
  await writeProjectFile(options.dataDir, id, value)
  await appendJsonLine(pathOf(options.dataDir, id, 'ops.jsonl'), {
    at: now, actor: 'system', baseRevision: 0, revision: 1, ops: [], kind: 'create',
  } satisfies LogRow)
  await setIndex(options.dataDir, meta)
  return { meta, deck: value.deck, assets: [], warnings: [], ...(value.payload === undefined ? {} : { payload: value.payload }) }
}

/** 读工程；`view=meta` 时不返回 deck。 */
export async function readProject(dataDir: string, id: string, view: 'meta' | 'full' = 'full'): Promise<Project | { meta: ProjectMeta }> {
  const value = await readProjectFile(dataDir, id)
  if (view === 'meta') return { meta: value.meta }
  return { meta: value.meta, deck: value.deck, assets: value.assets ?? [], warnings: value.warnings ?? [], ...(value.payload === undefined ? {} : { payload: value.payload }) }
}

/** 统一提交流程：快照 → 追加日志 → 原子写工程 → 更新索引，四步顺序固定。 */
async function commitRevision(
  dataDir: string,
  id: string,
  current: ProjectFile,
  deck: Deck,
  log: { baseRevision: number; revision: number; ops: Op[]; kind: LogRow['kind']; actor: Actor },
  at: number,
): Promise<ProjectMeta> {
  await snapshot(dataDir, current)
  await appendJsonLine(pathOf(dataDir, id, 'ops.jsonl'), { at, ...log } satisfies LogRow)
  const meta: ProjectMeta = { ...current.meta, updatedAt: at, revision: log.revision, slideCount: deck.slides.length }
  await writeProjectFile(dataDir, id, { ...current, meta, deck: { ...deck, revision: meta.revision } })
  await setIndex(dataDir, meta)
  return meta
}

/** 改标题/主题/画幅/品牌锁；revision 递增并记一条 patch 日志。 */
export async function patchProject(dataDir: string, id: string, patch: Partial<Pick<ProjectMeta, 'title' | 'themeId' | 'masterId' | 'aspect' | 'brandLocked'>>, baseRevision: number, actor: Actor = 'user'): Promise<ProjectMeta> {
  return LOCKS.run(id, async () => {
    const current = await readProjectFile(dataDir, id)
    if (current.meta.revision !== baseRevision) throw new Error(`REVISION_CONFLICT:${current.meta.revision}`)
    const next = current.meta.revision + 1
    const deck: Deck = { ...current.deck, ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.aspect !== undefined ? { aspect: patch.aspect } : {}) }
    return commitRevision(dataDir, id, current, deck, { baseRevision, revision: next, ops: [], kind: 'patch', actor }, Date.now())
  })
}

/** 应用一批 op（调用方已校验白名单与形状）；原子生效。 */
export async function applyProjectOps(dataDir: string, id: string, baseRevision: number, ops: Op[], actor: Actor = 'user'): Promise<{ revision: number; affected: string[] }> {
  return LOCKS.run(id, async () => {
    const current = await readProjectFile(dataDir, id)
    if (current.meta.revision !== baseRevision) throw new Error(`REVISION_CONFLICT:${current.meta.revision}`)
    const result = applyOps(current.deck, ops)
    if (!result.ok) throw new Error(`OP_UNSUPPORTED:${result.issue.message}`)
    const next = await commitRevision(dataDir, id, current, result.deck, { baseRevision, revision: current.meta.revision + 1, ops, kind: 'ops', actor }, Date.now())
    return { revision: next.revision, affected: result.affected }
  })
}

/** 整体替换三工位载荷；与 op 同一锁、同一快照/日志流程。 */
export async function replaceProjectPayload(dataDir: string, id: string, baseRevision: number, payload: StationPayload, actor: Actor = 'user'): Promise<{ revision: number }> {
 return LOCKS.run(id, async () => {
  const current = await readProjectFile(dataDir, id)
  if (current.meta.revision !== baseRevision) throw new Error(`REVISION_CONFLICT:${current.meta.revision}`)
  if (current.meta.kind !== payload.kind) throw new Error(`OP_UNSUPPORTED:载荷类型与工程不一致`)
  const next = current.meta.revision + 1
  const at = Date.now()
  await snapshot(dataDir, current)
  await appendJsonLine(pathOf(dataDir, id, 'ops.jsonl'), { at, actor, baseRevision, revision: next, ops: [], kind: 'patch' } satisfies LogRow)
  const meta: ProjectMeta = { ...current.meta, updatedAt: at, revision: next }
  await writeProjectFile(dataDir, id, { ...current, meta, payload, deck: { ...current.deck, revision: next } })
  await setIndex(dataDir, meta)
  return { revision: next }
 })
}

/** 撤销上一批：把 baseRevision 的快照写成新修订（revision 仍递增）。 */
export async function undoProject(dataDir: string, id: string, baseRevision: number): Promise<{ revision: number }> {
  return LOCKS.run(id, async () => {
    const current = await readProjectFile(dataDir, id)
    if (current.meta.revision !== baseRevision) throw new Error(`REVISION_CONFLICT:${current.meta.revision}`)
    const { rows } = await readJsonLines<LogRow>(pathOf(dataDir, id, 'ops.jsonl'))
    const last = rows.filter(row => row.kind !== 'create' && row.kind !== 'undo').at(-1)
    if (!last) throw new Error('REVISION_CONFLICT:没有可撤销的修订')
    const target = await readJsonFile<ProjectFile | null>(pathOf(dataDir, id, '.history', `r${last.baseRevision}.json`), null)
    if (!target) throw new Error('REVISION_CONFLICT:缺少撤销快照')
    const next = current.meta.revision + 1
    const at = Date.now()
    await commitRevision(dataDir, id, current, target.deck, { baseRevision, revision: next, ops: [], kind: 'undo', actor: 'user' }, at)
    return { revision: next }
  })
}

/** 恢复到某个历史修订；同样生成新修订，不回退 revision。 */
export async function restoreProject(dataDir: string, id: string, targetRevision: number): Promise<{ revision: number }> {
  return LOCKS.run(id, async () => {
    const current = await readProjectFile(dataDir, id)
    const target = await readJsonFile<ProjectFile | null>(pathOf(dataDir, id, '.history', `r${targetRevision}.json`), null)
    if (!target) throw new Error('PROJECT_NOT_FOUND:找不到该修订快照')
    const next = current.meta.revision + 1
    await commitRevision(dataDir, id, current, target.deck, { baseRevision: current.meta.revision, revision: next, ops: [], kind: 'restore', actor: 'user' }, Date.now())
    return { revision: next }
  })
}

/** 复制工程；只复制结构，revision 从 1 开始。 */
export async function duplicateProject(dataDir: string, id: string, title?: string, storageRoot?: string): Promise<Project> {
  const current = await readProjectFile(dataDir, id)
  const copyTitle = title?.trim() || `${current.meta.title}（副本）`
  const deck = JSON.parse(JSON.stringify(current.deck)) as Deck
  deck.title = copyTitle
  return createProject({
    dataDir, kind: current.meta.kind, title: copyTitle, source: 'clone', originId: current.meta.id, deck,
    ...(storageRoot === undefined ? {} : { storageRoot }),
  })
}

/** 软删：整目录移到 trash，再从索引移除。 */
export async function deleteProject(dataDir: string, id: string): Promise<void> {
  await LOCKS.run(id, async () => {
    const target = projectPath(dataDir, id)
    const local = join(dataDir, 'projects', id)
    await mkdir(join(dataDir, 'trash'), { recursive: true })
    const trash = join(dataDir, 'trash', `${id}-${Date.now()}`)
    try {
      await rename(target, trash)
    } catch (error) {
      // 自定义保存根与工作台数据目录跨盘时 rename 会 EXDEV；先复制再删源，避免删一半。
      if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
      await cp(target, trash, { recursive: true, force: true })
      await rm(target, { recursive: true, force: true })
    }
    // 自定义根还留下 `<dataDir>/projects/<id>/.root` 指针，必须一并清掉。
    if (resolve(target) !== resolve(local)) await rm(local, { recursive: true, force: true })
    await removeIndex(dataDir, id)
    // 索引移除已足以让列表消失；目录留在 trash 由 GC 30 天后清理。
  })
}

/** 读修订历史（来自 ops 日志，宽松解析）。 */
export async function listHistory(dataDir: string, id: string, limit = 20): Promise<HistoryEntry[]> {
  const { rows } = await readJsonLines<LogRow>(pathOf(dataDir, id, 'ops.jsonl'))
  return rows
    .filter(row => typeof row?.revision === 'number' && Array.isArray(row.ops))
    .map(row => ({ revision: row.revision, at: row.at, actor: row.actor, opCount: row.ops.length, kind: row.kind ?? 'ops' }))
    .sort((a, b) => b.revision - a.revision)
    .slice(0, Math.min(Math.max(limit, 1), 100))
}

/**
 * 崩溃恢复：主文件落后于日志时，从快照重放日志。
 *
 * @returns 恢复的修订数；0 表示无需恢复。
 */
export async function recoverProject(dataDir: string, id: string): Promise<number> {
  return LOCKS.run(id, async () => {
    const current = await readProjectFile(dataDir, id)
    const { rows } = await readJsonLines<LogRow>(pathOf(dataDir, id, 'ops.jsonl'))
    const last = rows.at(-1)
    if (!last || last.revision <= current.meta.revision) return 0
    const base = await readJsonFile<ProjectFile | null>(pathOf(dataDir, id, '.history', `r${current.meta.revision}.json`), current)
    let deck = base?.deck ?? current.deck
    let revision = current.meta.revision
    for (const row of rows.filter(item => item.revision > current.meta.revision)) {
      const applied = applyOps(deck, row.ops)
      if (applied.ok) deck = applied.deck
      revision = row.revision
    }
    const meta: ProjectMeta = { ...current.meta, revision, updatedAt: Date.now(), slideCount: deck.slides.length }
    await writeProjectFile(dataDir, id, { ...current, meta, deck: { ...deck, revision } })
    await setIndex(dataDir, meta)
    return revision - current.meta.revision
  })
}



/**
 * 工程仓储接口：服务只依赖这五个动作。
 *
 * 默认实现直接落本机磁盘；测试可注入替身，不必真的建目录。
 * 方法签名与下面的自由函数一致，迁移时不用改调用形状。
 */
export interface ProjectRepo {
  create: typeof createProject
  read: typeof readProject
  directory: typeof projectDirectory
  replacePayload: typeof replaceProjectPayload
  applyOps: typeof applyProjectOps
}

/** 默认仓储：本机 `dataDir` 下的 `projects/`。 */
export const projectRepo: ProjectRepo = {
  create: createProject,
  read: readProject,
  directory: projectDirectory,
  replacePayload: replaceProjectPayload,
  applyOps: applyProjectOps,
}