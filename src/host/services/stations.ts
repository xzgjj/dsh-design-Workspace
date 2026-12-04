/**
 * 三工位的检查与导出：网页、卡片、文字共用同一入口。
 *
 * 没有 Playwright 时卡片不出 PNG；没有 LibreOffice 时网页不出 PDF；
 * 都以 `available:false` 明确降级，而不是 500。
 */

import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { CardSet, Project, StationPayload, TextDoc, WebProject } from '../../shared/contract.js'
import { normalizeCardPlan, planToCards } from '../../shared/card-plan.js'
import { renderCardDeck } from '../../shared/card-render.js'
import { DesDesignError } from '../errors.js'
import { addLibraryItem } from '../repository/library-repo.js'
import { projectRepo, type ProjectRepo } from '../repository/project-repo.js'
import { writeFileAtomic } from '../storage/atomic.js'
import { readTextIfExists, writeDerived } from '../storage/derived.js'
import { projectRootOf } from '../storage/paths.js'
import { prepareExportDir } from '../storage/export-dest.js'
import type { EngineAdapter } from '../adapters/contract.js'
import type { TraceRecorder } from '../trace/recorder.js'

/** 检查项：错误阻断导出，警告提示可继续。 */
export interface CheckIssue {
 level: 'error' | 'warn'
 code: 'BROKEN_LINK' | 'ALT_MISSING' | 'CONTRAST_UNKNOWN' | 'CARD_LONG' | 'TEXT_EMPTY'
 message: string
}

/** 检查结果。 */
export interface CheckReport {
 ok: boolean
 issues: CheckIssue[]
}

function escapeHtml(value: string): string {
 return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * 静态检查（纯函数）。
 *
 * @param payload - 已校验的载荷。
 */
export function checkPayload(payload: StationPayload): CheckReport {
 const issues: CheckIssue[] = []
 if (payload.kind === 'page') {
  const known = new Set(payload.web.pages.map(page => page.id))
  const paths = new Set(payload.web.outline.map(item => item.path))
  for (const page of payload.web.pages) {
   for (const match of page.html.matchAll(/href="([^"]+)"/g)) {
    const target = match[1]
    if (target === undefined) continue
    if (target.startsWith('#') || target.startsWith('http') || target.startsWith('mailto:') || target.startsWith('tel:')) continue
    const normalized = target.replace(/^\.?\//, '')
    if (!known.has(normalized) && !paths.has(normalized)) {
     issues.push({ level: 'error', code: 'BROKEN_LINK', message: `页面 ${page.id} 指向不存在的 ${target}` })
    }
   }
   for (const match of page.html.matchAll(/<img(?![^>]*\balt=)[^>]*>/gi)) {
    issues.push({ level: 'warn', code: 'ALT_MISSING', message: `页面 ${page.id} 有图片缺少 alt` })
   }
  }
  if (payload.web.pages.length === 0) issues.push({ level: 'error', code: 'BROKEN_LINK', message: '还没有任何页面' })
 } else if (payload.kind === 'card') {
  for (const card of payload.cards.cards) {
   if (card.body.length > 120) issues.push({ level: 'warn', code: 'CARD_LONG', message: `${card.title} 正文超过 120 字` })
  }
 } else if (payload.text.rewritten.trim() === '' && payload.text.source.trim() === '') {
  issues.push({ level: 'warn', code: 'TEXT_EMPTY', message: '还没有原文或改写内容' })
 }
 return { ok: issues.every(item => item.level !== 'error'), issues }
}

interface ExportFileInfo { name: string; path: string; bytes: number }

async function writeArtifact(dir: string, name: string, content: string): Promise<ExportFileInfo> {
 const path = join(dir, name)
 await writeFileAtomic(path, content)
 return { name, path, bytes: Buffer.byteLength(content, 'utf8') }
}

function pageHtml(web: WebProject, pages: Array<{ name: string; path: string }>): string {
 const body = pages.map(page => `<li><a href="${escapeHtml(page.name)}">${escapeHtml(page.name)}</a></li>`).join('')
 return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(web.brief.title)}</title><ul>${body}</ul>`
}

/** 卡片导出 = 真引擎渲染：与工位内预览、导出目录用的是同一份产物。 */
function cardsHtml(title: string, cards: CardSet): string {
 return renderCardDeck(normalizeCardPlan({ title, aspect: cards.aspect, theme: cards.theme, cards: cards.cards }).plan)
}

function markdownOf(text: TextDoc): string {
 if (text.segments.length === 0) return text.rewritten
 return text.segments.map(segment => {
  if (segment.kind === 'delete') return ''
  if (segment.kind === 'keep') return segment.before
  return segment.after
 }).filter(Boolean).join('\n\n')
}

/** 三工位服务。 */
export class StationService {
 /** 最近一次生成留下的降级原因；预览要如实展示，不能只回一份"干净"的 HTML。 */
 private readonly degradedById = new Map<string, string[]>()

 constructor(
  private readonly dataDir: string,
  private readonly pageEngine?: EngineAdapter,
  private readonly trace?: TraceRecorder,
  /** 默认导出目录设置；空串表示各工程自己的 exports。 */
  private readonly exportDefaults: () => Promise<string> = async () => '',
  /** 仓储可替换：测试注入替身，生产用默认本机实现。 */
  private readonly repo: ProjectRepo = projectRepo,
 ) {}

 private dirOf(id: string): string {
  return this.repo.directory(this.dataDir, id)
 }

 /** 提交新载荷；所有工位写盘都从这一个出口升版本。 */
 private commit(id: string, baseRevision: number, payload: StationPayload, actor: 'chat' | 'user' = 'user'): Promise<{ revision: number }> {
  return this.repo.replacePayload(this.dataDir, id, baseRevision, payload, actor)
 }
 private async load(id: string): Promise<Project> {
  let project: Project
  try {
   project = (await this.repo.read(this.dataDir, id, 'full')) as Project
  } catch (error) {
   // 仓储抛 `PROJECT_NOT_FOUND:<id>` 字符串错误；翻成对外错误码，别把内部 id 漏进响应。
   const message = error instanceof Error ? error.message : String(error)
   if (message.startsWith('PROJECT_NOT_FOUND')) throw new DesDesignError('PROJECT_NOT_FOUND', '工程不存在或已删除')
   throw error
  }
  if (project.meta.kind === 'ppt') throw new DesDesignError('OP_UNSUPPORTED', '演示文稿请走 PPT 工位')
  if (project.payload === undefined) throw new DesDesignError('BAD_REQUEST', '该工程还没有工位载荷')
  return project
 }

 /**
  * 读工程并断言工位类型；四类读写入口共用，避免每个方法重写三行前置。
  *
  * @param id - 工程 id。
  * @param kind - 期望的载荷类型。
  * @throws DesDesignError OP_UNSUPPORTED 类型不符。
  */
 private async loadOf<K extends 'page' | 'card'>(id: string, kind: K): Promise<{ project: Project; payload: Extract<StationPayload, { kind: K }> }> {
  const project = await this.load(id)
  const payload = project.payload as StationPayload
  if (payload.kind !== kind) {
   throw new DesDesignError('OP_UNSUPPORTED', kind === 'page' ? '该操作只支持网页工位' : '该操作只支持卡片工位')
  }
  return { project, payload: payload as Extract<StationPayload, { kind: K }> }
 }

 /**
  * 网页真渲染（S1）：把 brief 交给网页引擎落成单页 HTML，回写首屏并升版本。
  *
  * 引擎缺失时不抛 500：返回 `degraded` 让界面显示"未接通"，载荷保持原样。
  *
  * @param id - 工程 id。
  * @param brief - 可选的本次 brief 覆盖（标题/目标/受众/分节）。
  */
 async generatePage(id: string, brief?: { title?: string; goal?: string; audience?: string; sections?: string[]; styleId?: string }): Promise<unknown> {
  const { project, payload } = await this.loadOf(id, 'page')
  if (this.pageEngine === undefined) {
   return { ok: false, revision: project.meta.revision, degraded: ['page-engine-missing'], reason: '网页引擎未注入' }
  }
  const root = this.dirOf(id)
  const outputDir = join(root, 'exports')
  const first = payload.web
  const firstPage = first.pages[0]
  const sections = brief?.sections ?? first.outline[0]?.sections ?? []
  const result = await this.pageEngine.generate({
   projectId: id,
   outputDir,
   brief: {
    title: brief?.title ?? first.brief.title,
    goal: brief?.goal ?? first.brief.goal,
    audience: brief?.audience ?? first.brief.audience,
    sections: sections.length > 0 ? sections : ['目标与背景', '方案要点', '下一步'],
    styleId: brief?.styleId ?? first.style.directionId,
   },
  })
  this.degradedById.set(id, result.degraded)
  if (result.ok && firstPage !== undefined) {
   const html = result.primary === null ? firstPage.html : await readFile(result.primary, 'utf8')
   const next: StationPayload = {
    ...payload,
    web: {
     ...first,
     pages: first.pages.map((page, index) => (index === 0 ? { ...page, html, status: 'ready' as const } : page)),
    },
   }
   const saved = await this.commit(id, project.meta.revision, next)
   return {
    ok: result.ok,
    revision: saved.revision,
    files: result.files,
    primary: result.primary,
    degraded: result.degraded,
   }
  }
  return { ok: result.ok, revision: project.meta.revision, files: result.files, primary: result.primary, degraded: result.degraded }
 }

 /** 网页预览：直接读渲染出的 HTML；没生成过就 `available:false`。 */
 async pagePreview(id: string): Promise<unknown> {
  const project = await this.load(id)
  if (this.pageEngine === undefined) return { available: false, html: null, degraded: ['page-engine-missing'], reason: '网页引擎未注入' }
  const preview = await this.pageEngine.preview({ projectId: id, outputDir: join(this.dirOf(id), 'exports') })
  return { ...preview, degraded: this.degradedById.get(id) ?? preview.degraded ?? [] }
 }

 /**
  * 读当前网页 HTML 与版本；智能体改页前必须先读，避免凭记忆覆盖。
  *
  * @param id - 工程 id。
  */
 async readPage(id: string): Promise<{ available: boolean; html: string | null; revision: number }> {
  return this.artifactOf(id, 'page.html')
 }

 /**
  * 用整份 HTML 替换当前网页并升版本；给智能体 `web_page_update` 使用。
  *
  * 写入前只做体积与空内容校验，不试图清洗 HTML：网页是用户资产，
  * 结构性错误交给 `check` 报，而不是在写入口偷偷改写。
  *
  * @param id - 工程 id。
  * @param html - 完整网页 HTML。
  * @throws DesDesignError BAD_REQUEST 空内容或超过 2MB。
  */
 async writePage(id: string, html: string): Promise<{ ok: true; revision: number; files: string[] }> {
  if (html.trim() === '') throw new DesDesignError('BAD_REQUEST', '网页 HTML 不能为空')
  if (html.length > 2_000_000) throw new DesDesignError('BAD_REQUEST', '网页 HTML 超过 2MB')
  const { project, payload } = await this.loadOf(id, 'page')
  const outputDir = join(this.dirOf(id), 'exports')
  const htmlPath = join(outputDir, 'page.html')
  const current = await readTextIfExists(htmlPath)
  // 模型重试同一份 HTML 时不要白涨 revision：内容相同直接回当前版本。
  if (current === html) return { ok: true, revision: project.meta.revision, files: ['page.html'] }
  await mkdir(outputDir, { recursive: true })
  const first = payload.web.pages[0]
  const next: StationPayload = first === undefined
   ? payload
   : { ...payload, web: { ...payload.web, pages: [{ ...first, html, status: 'ready' as const }, ...payload.web.pages.slice(1)] } }
  // 先把产物写到目标位置，再提交版本；提交失败由 writeDerived 把页面回滚到旧内容。
  const saved = await writeDerived(htmlPath, html, () =>
   this.commit(id, project.meta.revision, next, 'chat'))
  return { ok: true, revision: saved.revision, files: ['page.html'] }
 }

 /**
  * 读卡片组（模型改卡前必须先读，避免凭记忆整组覆盖）。
  *
  * @param id - 工程 id。
  */
 async readCards(id: string): Promise<{ revision: number; set: CardSet }> {
  const { project, payload } = await this.loadOf(id, 'card')
  return { revision: project.meta.revision, set: payload.cards }
 }

 /**
  * 整组写卡片（卡片工位真引擎入口）：归一化 → 落载荷 → 真渲染 `exports/cards.html`。
  *
  * 降级不抛：字段越界会被截断并在 `warnings` 里说明；只有载荷整体非法才报错。
  *
  * @param id - 工程 id。
  * @param raw - `{title?, aspect?, theme?, cards}`；卡片字段见 `card-plan.ts`。
  * @throws DesDesignError PROJECT_NOT_FOUND / OP_UNSUPPORTED / BAD_REQUEST（空组）
  */
 async writeCards(id: string, raw: unknown): Promise<{ ok: true; revision: number; files: string[]; warnings: string[] }> {
  const { project, payload } = await this.loadOf(id, 'card')
  const { plan, warnings } = normalizeCardPlan(raw)
  // 先渲染再落盘：渲染是纯函数，产物与载荷必须同向提交。
  const html = renderCardDeck(plan)
  const next: StationPayload = { kind: 'card', cards: planToCards(plan, payload.cards.groupId) }
  const dir = join(this.dirOf(id), 'exports')
  await mkdir(dir, { recursive: true })
  // 产物先落地，再升版本；提交失败时由 writeDerived 回滚 cards.html。
  const saved = await writeDerived(join(dir, 'cards.html'), html, () =>
   this.commit(id, project.meta.revision, next, 'chat'))
  return { ok: true, revision: saved.revision, files: ['cards.html'], warnings }
 }

 /**
  * 卡片预览：读真引擎产物；没写过就 `available:false`。
  *
  * @param id - 工程 id。
  */
 async cardsPreview(id: string): Promise<{ available: boolean; html: string | null; revision: number }> {
  return this.artifactOf(id, 'cards.html')
 }

 /**
  * 读工位导出产物；没写过就 vailable:false，不区分"没写"与"暂时读不了"。
  */
 private async artifactOf(id: string, file: string): Promise<{ available: boolean; html: string | null; revision: number }> {
  const project = await this.load(id)
  try {
   const html = await readFile(join(this.dirOf(id), 'exports', file), 'utf8')
   return { available: true, html, revision: project.meta.revision }
  } catch {
   // 产物不存在或暂不可读：界面按"未生成"展示，版本仍取工程当前值。
   return { available: false, html: null, revision: project.meta.revision }
  }
 }

 /** 只读检查；不写盘。 */
 async check(id: string): Promise<CheckReport> {
  const project = await this.load(id)
  return checkPayload(project.payload as StationPayload)
 }

 /** 卡片/网页截图能力：当前部署无 Playwright，统一说明可手工兜底。 */
 async renderInfo(id: string): Promise<unknown> {
  const project = await this.load(id)
  return { available: false, revision: project.meta.revision, reason: '当前未安装 Playwright，可用导出的 HTML 外部截图' }
 }

 /**
  * 导出到 `<projectDir>/exports/`；给了 `dest` 就落用户指定目录。
  *
  * 自定义目录不登记素材库：素材库只索引工程目录内的相对路径，
  * 把外部绝对路径塞进去会让"重新链接"失去意义。
  *
  * @param id - 工程 id。
  * @param dest - 用户指定的绝对目录；缺省走工程默认目录。
  * @throws DesDesignError BAD_REQUEST 目录非法或导出前检查未通过。
  */
 async exportStation(id: string, dest?: string): Promise<unknown> {
  const project = await this.load(id)
  const report = checkPayload(project.payload as StationPayload)
  if (!report.ok) throw new DesDesignError('BAD_REQUEST', `导出前检查未通过：${report.issues.filter(item => item.level === 'error').map(item => item.message).join('；')}`)
  const custom = await prepareExportDir(dest)
  const configured = custom ?? await prepareExportDir(await this.exportDefaults())
  const dir = configured ?? join(this.dirOf(id), 'exports')
  await mkdir(dir, { recursive: true })
  const payload = project.payload as StationPayload
  const files: ExportFileInfo[] = []
  const root = this.dirOf(id)
  if (payload.kind === 'page') {
   for (const page of payload.web.pages) {
    files.push(await writeArtifact(dir, `page-${page.id}.html`, page.html === '' ? '<!doctype html><meta charset="utf-8"><p>空白页</p>' : page.html))
   }
   files.push(await writeArtifact(dir, 'index.html', pageHtml(payload.web, files.map(file => ({ name: file.name, path: file.name })))))
  } else if (payload.kind === 'card') {
   files.push(await writeArtifact(dir, 'cards.html', cardsHtml(project.meta.title, payload.cards)))
  } else {
   files.push(await writeArtifact(dir, 'document.md', markdownOf(payload.text)))
  }
  const entry = payload.kind === 'page' ? 'index.html' : payload.kind === 'card' ? 'cards.html' : 'document.md'
  const work = configured === null && projectRootOf(this.dataDir, id) === null
   ? await addLibraryItem(this.dataDir, {
    root,
    entry: join('exports', entry),
    kind: payload.kind === 'text' ? 'file' : 'html',
    title: project.meta.title,
    skill: 'des-design',
   })
   : null
  for (const file of files) this.trace?.artifact('station.export', file.path, file.bytes, { projectId: id, name: file.name })
  await this.trace?.flush()
  return { revision: project.meta.revision, files, issues: report.issues, work, dest: dir, degraded: ['卡片 PNG 需外部截图', '网页 PDF 需 LibreOffice'] }
 }
}
