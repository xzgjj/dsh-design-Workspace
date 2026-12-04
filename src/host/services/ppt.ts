/**
 * PPT 工位业务层：导出、候选画框与渲染降级。
 *
 * 引擎只经 `adapters/engine.ts` 调用；这里不 import 任何 `dsh-ppt` 文件。
 * 导出产物固定落在 `<projectDir>/exports/`，不污染会话 cwd。
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Deck, Project, ProjectMeta, Slide } from '../../shared/contract.js'
import { FRAME_ID_PATTERN } from '../../shared/frame-id.js'
import { DesDesignError } from '../errors.js'
import { projectRepo, type ProjectRepo } from '../repository/project-repo.js'
import type { EngineAdapter } from '../adapters/engine.js'
import type { StyleCatalog } from '../adapters/contract.js'
import { createExportQueue, type ExportJobView } from '../jobs/export-queue.js'
import { prepareExportDir } from '../storage/export-dest.js'
import type { TraceRecorder } from '../trace/recorder.js'

const FRAME_TTL_MS = 24 * 60 * 60 * 1000
const FRAME_LIMIT = 4

interface FrameRecord {
  id: string
  slideId: string
  layout: string
  variant: string
  density: 'airy' | 'balanced' | 'compact'
  createdAt: number
  expiresAt: number
}

const LAYOUT_ALTERNATIVES: Array<{ layout: string; variant: string; density: FrameRecord['density'] }> = [
  { layout: 'bullets', variant: 'balanced', density: 'balanced' },
  { layout: 'kpi', variant: 'airy', density: 'airy' },
  { layout: 'comparison', variant: 'compact', density: 'compact' },
  { layout: 'cards', variant: 'balanced', density: 'balanced' },
]

/**
 * 计算候选画框（纯函数，便于单测）。
 *
 * @param slide - 当前页。
 * @param limit - 最多返回几个，2–4。
 */
export function buildFrames(slide: Slide, limit = 3): FrameRecord[] {
  const cap = Math.min(FRAME_LIMIT, Math.max(2, limit))
  const now = Date.now()
  return LAYOUT_ALTERNATIVES.filter(item => item.layout !== slide.layout)
    .slice(0, cap)
    .map(item => ({
      id: `frm-${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      slideId: slide.id,
      layout: item.layout,
      variant: item.variant,
      density: item.density,
      createdAt: now,
      expiresAt: now + FRAME_TTL_MS,
    }))
}

/** 导出结果里的单个文件。 */
export interface ExportFile {
  name: string
  path: string
  bytes: number
}

async function sizeOf(path: string): Promise<number> {
 try {
  return (await stat(path)).size
 } catch {
  return 0
 }
}

function basename(path: string): string {
 const parts = path.split(/[\\/]/)
 return parts[parts.length - 1] ?? path
}

/** PPT 工位服务；引擎不可用时只降级，不影响作品库。 */
export class PptService {
 private readonly queue = createExportQueue((id, signal, dest) => this.exportDeck(id, signal, dest), 1)
 /** 预览 HTML 缓存：键 `id:revision`，版本一变自然失效（旧键保留一轮，容量有上限）。 */
 private readonly previewCache = new Map<string, string>()

 constructor(
  private readonly dataDir: string,
  private readonly engine: EngineAdapter,
  private readonly trace?: TraceRecorder,
  /** 默认导出目录设置；空串表示各工程自己的 exports。 */
  private readonly exportDefaults: () => Promise<string> = async () => '',
  /** 仓储可替换：测试注入替身，生产用默认本机实现。 */
  private readonly repo: ProjectRepo = projectRepo,
 ) {}

 /** 引擎探测结果；UI 用它决定导出按钮是否可用。 */
 async engineStatus(): Promise<unknown> {
  return this.engine.probe()
 }

 /** 运行时样式目录：主题 / 蓝图 / 范本由引擎给，界面按能力渲染。 */
 async styles(): Promise<StyleCatalog> {
  return this.engine.styles()
 }

 /**
  * 旧稿打开：pptx 交给引擎导入，成功则建一个演示文稿工程。
  *
  * @param input - pptx 绝对路径与可选标题。
  */
 async importPptx(input: { path: string; title?: string }): Promise<Project> {
  if (input.path.trim() === '') throw new DesDesignError('BAD_REQUEST', '必须给出 pptx 路径')
  const outputDir = join(this.dataDir, 'imports', `imp-${Date.now()}`)
  await mkdir(outputDir, { recursive: true })
  let raw: Record<string, unknown>
  try {
   raw = await this.engine.importDeck({ pptxPath: input.path, outputDir })
  } catch (error) {
   throw new DesDesignError('OP_UNSUPPORTED', '旧稿格式无法识别或已损坏', { cause: error })
  }
  const deck = (raw.deck ?? raw) as Partial<Deck>
  if (!Array.isArray(deck.slides) || deck.slides.length === 0) {
   throw new DesDesignError('OP_UNSUPPORTED', '引擎返回的不是可编辑稿件（缺 slides）')
  }
  return this.repo.create({
   dataDir: this.dataDir,
   kind: 'ppt',
   title: input.title ?? (typeof deck.title === 'string' ? deck.title : '导入的演示文稿'),
   source: 'import',
   deck: deck as Deck,
  })
 }

 /** 排队导出；返回任务视图（queued 或 running）。`dest` 为空走工程默认目录。 */
 enqueueExport(id: string, dest?: string): ExportJobView {
  return this.queue.enqueue(id, dest)
 }

 /** 查任务：不属于该工程时返回 null，避免跨工程偷看。 */
 exportJob(id: string, jobId: string): ExportJobView | null {
  const job = this.queue.get(jobId)
  return job !== null && job.projectId === id ? job : null
 }

 cancelExport(id: string, jobId: string): boolean {
  const job = this.queue.get(jobId)
  return job !== null && job.projectId === id ? this.queue.cancel(jobId) : false
 }

 /**
  * 生成 HTML/PPTX/工程 JSON。
  *
  * @param id - 工程 id。
  * @param signal - 导出任务取消信号。
 * @param dest - 用户指定的绝对目录；缺省走工程默认 exports。
  */
 async exportDeck(id: string, signal?: AbortSignal, dest?: string): Promise<unknown> {
  const project = (await this.repo.read(this.dataDir, id, 'full')) as Project
  if (project.meta.kind !== 'ppt') throw new DesDesignError('BAD_REQUEST', '只有演示文稿工程可以导出')
  const defaultDir = join(this.repo.directory(this.dataDir, id), 'exports')
  const outputDir = (await prepareExportDir(dest))
   ?? (await prepareExportDir(await this.exportDefaults()))
   ?? defaultDir
  await mkdir(outputDir, { recursive: true })
  try {
   const result = await this.engine.build({ outputDir, deck: project.deck as Deck, signal })
   if (!result.ok) throw new DesDesignError('EXPORT_FAILED', '引擎未能生成完整产物')
   const files: ExportFile[] = []
   for (const path of [result.files.html, result.files.pptx, result.files.json]) {
    if (path === '') continue
    files.push({ name: basename(path), path, bytes: await sizeOf(path) })
   }
   // `last.json` 始终留在工程目录，供预览按 revision 命中；html 可以指向自定义目录。
   if (result.files.html !== '') {
    await mkdir(defaultDir, { recursive: true })
    await writeFile(join(defaultDir, 'last.json'), JSON.stringify({ revision: project.meta.revision, html: result.files.html }), 'utf8')
   }
   for (const file of files) this.trace?.artifact('ppt.export', file.path, file.bytes, { projectId: id, name: file.name })
   await this.trace?.flush()
   return { revision: project.meta.revision, files, quality: result.quality }
  } catch (error) {
   if (error instanceof DesDesignError) throw error
   throw new DesDesignError('EXPORT_FAILED', '演示文稿导出失败，请重试', { cause: error })
  }
 }

 /** 渲染不装 LibreOffice 时必须降级，不抛 500。 */
 async renderInfo(id: string): Promise<unknown> {
  const project = (await this.repo.read(this.dataDir, id, 'meta')) as { meta: ProjectMeta }
  return { available: false, revision: project.meta.revision, reason: '缺少 LibreOffice 渲染组件，HTML/PPTX 仍可导出' }
 }

 /**
  * 读最近一次导出的 HTML，供 iframe 沙箱预览。
  *
  * @returns 与当前 revision 对得上的 HTML；过期则 null，避免展示旧稿冒充新稿。
  */
 async previewHtml(id: string): Promise<string | null> {
  const project = (await this.repo.read(this.dataDir, id, 'meta')) as { meta: ProjectMeta }
  const key = `${id}:${project.meta.revision}`
  const cached = this.previewCache.get(key)
  if (cached !== undefined) return cached
  const pointer = join(this.repo.directory(this.dataDir, id), 'exports', 'last.json')
  try {
   const record = JSON.parse(await readFile(pointer, 'utf8')) as { revision?: number; html?: string }
   if (record.revision !== project.meta.revision || typeof record.html !== 'string') return null
   const html = await readFile(record.html, 'utf8')
   this.previewCache.set(key, html)
   // 只留最近 24 份，防止长时间使用把内存顶上去。
   if (this.previewCache.size > 24) this.previewCache.delete(this.previewCache.keys().next().value as string)
   return html
  } catch {
   return null
  }
 }

 private fileOf(id: string, frameId: string): string {
  if (!FRAME_ID_PATTERN.test(frameId)) throw new DesDesignError('BAD_REQUEST', '候选 id 非法')
  return join(this.repo.directory(this.dataDir, id), 'frames', `${frameId}.json`)
 }

 /**
  * 为某页生成候选；只写临时文件，采用才进工程。
  *
  * @param id - 工程 id。
  * @param slideId - 页 id；缺省取第一页。
  */
 async createFrames(id: string, slideId?: string): Promise<FrameRecord[]> {
  const project = (await this.repo.read(this.dataDir, id, 'full')) as Project
  if (project.meta.kind !== 'ppt') throw new DesDesignError('BAD_REQUEST', '只有演示文稿工程可以出候选')
  const slide = project.deck.slides.find(item => item.id === slideId) ?? project.deck.slides[0]
  if (slide === undefined) throw new DesDesignError('BAD_REQUEST', '工程没有可出候选的页')
  const frames = buildFrames(slide, 3)
  const dir = join(this.repo.directory(this.dataDir, id), 'frames')
  await mkdir(dir, { recursive: true })
  await Promise.all(frames.map(frame => writeFile(this.fileOf(id, frame.id), JSON.stringify(frame), 'utf8')))
  return frames
 }

 /**
  * 采用候选：校验 TTL 与工程版本，再走统一 op 事务。
  *
  * @param id - 工程 id。
  * @param frameId - 候选 id。
  * @param baseRevision - 客户端读到的版本。
  */
 async adoptFrame(id: string, frameId: string, baseRevision: number): Promise<unknown> {
  if (!Number.isInteger(baseRevision) || baseRevision < 1) throw new DesDesignError('BAD_REQUEST', 'baseRevision 必须是正整数')
  const path = this.fileOf(id, frameId)
  let frame: FrameRecord
  try {
   frame = JSON.parse(await readFile(path, 'utf8')) as FrameRecord
  } catch {
   throw new DesDesignError('NOT_FOUND', '候选已过期或不存在')
  }
  if (frame.expiresAt <= Date.now()) {
   await rm(path, { force: true })
   throw new DesDesignError('NOT_FOUND', '候选已过期，请重新生成')
  }
  let result: { revision: number; affected: string[] }
  try {
   result = await this.repo.applyOps(this.dataDir, id, baseRevision, [{ type: 'set-layout', slideId: frame.slideId, layout: frame.layout, variant: frame.variant }], 'chat')
  } catch (error) {
   const message = error instanceof Error ? error.message : String(error)
   if (message.startsWith('REVISION_CONFLICT')) {
    const current = message.split(':')[1]
    throw new DesDesignError('REVISION_CONFLICT', current ? `工程已在别处更新（当前 R${current}）` : '版本冲突', { details: { current: Number(current) } })
   }
   if (message.startsWith('PROJECT_NOT_FOUND')) throw new DesDesignError('PROJECT_NOT_FOUND', '工程不存在或已删除')
   throw error
  }
  await rm(path, { force: true })
  return { ...result, frameId, layout: frame.layout, variant: frame.variant }
 }

 /** 删除候选；不存在也按成功处理（幂等）。 */
 async deleteFrame(id: string, frameId: string): Promise<{ deleted: boolean }> {
  await rm(this.fileOf(id, frameId), { force: true })
  return { deleted: true }
 }
}
