/**
 * 三工位的检查与导出：网页、卡片、文字共用同一入口。
 *
 * 没有 Playwright 时卡片不出 PNG；没有 LibreOffice 时网页不出 PDF；
 * 都以 `available:false` 明确降级，而不是 500。
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { CardSet, Project, StationPayload, TextDoc, WebProject } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { projectDirectory, readProject } from '../repository/project-repo.js'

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
 await writeFile(path, content, 'utf8')
 return { name, path, bytes: Buffer.byteLength(content, 'utf8') }
}

function pageHtml(web: WebProject, pages: Array<{ name: string; path: string }>): string {
 const body = pages.map(page => `<li><a href="${escapeHtml(page.name)}">${escapeHtml(page.name)}</a></li>`).join('')
 return `<!doctype html><meta charset="utf-8"><title>${escapeHtml(web.brief.title)}</title><ul>${body}</ul>`
}

function cardsHtml(cards: CardSet): string {
 const items = cards.cards.map(card => `<figure class="card"><h2>${escapeHtml(card.title)}</h2><p>${escapeHtml(card.body)}</p></figure>`).join('')
 return `<!doctype html><meta charset="utf-8"><title>卡片组</title><style>body{margin:0;font-family:system-ui;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;padding:16px}.card{margin:0;padding:24px;border:1px solid #ddd;aspect-ratio:${cards.aspect.replace(':', '/')}}</style>${items}`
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
 constructor(private readonly dataDir: string) {}

 private async load(id: string): Promise<Project> {
  const project = (await readProject(this.dataDir, id, 'full')) as Project
  if (project.meta.kind === 'ppt') throw new DesDesignError('OP_UNSUPPORTED', '演示文稿请走 PPT 工位')
  if (project.payload === undefined) throw new DesDesignError('BAD_REQUEST', '该工程还没有工位载荷')
  return project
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
  * 导出到 `<projectDir>/exports/`。
  *
  * @param id - 工程 id。
  */
 async exportStation(id: string): Promise<unknown> {
  const project = await this.load(id)
  const report = checkPayload(project.payload as StationPayload)
  if (!report.ok) throw new DesDesignError('BAD_REQUEST', `导出前检查未通过：${report.issues.filter(item => item.level === 'error').map(item => item.message).join('；')}`)
  const dir = join(projectDirectory(this.dataDir, id), 'exports')
  await mkdir(dir, { recursive: true })
  const payload = project.payload as StationPayload
  const files: ExportFileInfo[] = []
  if (payload.kind === 'page') {
   for (const page of payload.web.pages) {
    files.push(await writeArtifact(dir, `page-${page.id}.html`, page.html === '' ? '<!doctype html><meta charset="utf-8"><p>空白页</p>' : page.html))
   }
   files.push(await writeArtifact(dir, 'index.html', pageHtml(payload.web, files.map(file => ({ name: file.name, path: file.name })))))
  } else if (payload.kind === 'card') {
   files.push(await writeArtifact(dir, 'cards.html', cardsHtml(payload.cards)))
  } else {
   files.push(await writeArtifact(dir, 'document.md', markdownOf(payload.text)))
  }
  return { revision: project.meta.revision, files, issues: report.issues, degraded: ['卡片 PNG 需外部截图', '网页 PDF 需 LibreOffice'] }
 }
}
