/**
 * 网页批注服务（P7）。
 *
 * 存储：`<dataDir>/annotations/<project>-<page>.json`，整文件原子写。
 * 一条批注一次写入——用户的诉求是"批注一次就自动记录一点"，
 * 因此 `create` 是单条追加，不做"画完再提交"。
 *
 * 数值边界（`ANNOTATION_MAX` / `ANNOTATION_NOTE_MAX`）是人工量的设计上界，
 * 不是性能实测值：条数超过就丢最旧，说明超长就拒收，避免单文件无限膨胀。
 */

import { join } from 'node:path'

import {
  ANNOTATION_MAX,
  ANNOTATION_MODES,
  ANNOTATION_NOTE_MAX,
  type Annotation,
  type AnnotationAnchor,
  type AnnotationBox,
  type AnnotationListView,
  type AnnotationMode,
} from '../../shared/annotations.js'
import { DesDesignError } from '../errors.js'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { readJsonFile, writeJsonAtomic } from '../storage/atomic.js'

/** 工程 id 与 `projectPath` 的规则一致：`des-` + 6..32 位小写字母数字。 */

/** 页面名必须是单个 `.html` 文件名（`page.html` / `p1.html`）。 */
const PAGE_NAME = /^[A-Za-z0-9_-]{1,64}\.html$/

/** 落盘结构；`nextSeq` 单独存，删除后编号不回收。 */
interface StoreFile {
  projectId: string
  page: string
  nextSeq: number
  items: Annotation[]
}

function fail(code: 'BAD_REQUEST' | 'NOT_FOUND', message: string): never {
  throw new DesDesignError(code, message)
}

/** 校验并裁剪说明文本。 */
function normalizeNote(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') fail('BAD_REQUEST', 'note must be a string')
  const note = value.trim()
  if (note.length > ANNOTATION_NOTE_MAX) fail('BAD_REQUEST', `note is too long (max ${String(ANNOTATION_NOTE_MAX)} chars)`)
  return note
}

/** 校验归一化矩形；点选的宽高强制归零，避免"点选也带框"。 */
function normalizeBox(value: unknown, mode: AnnotationMode): AnnotationBox {
  if (typeof value !== 'object' || value === null) fail('BAD_REQUEST', 'anchor.box is required')
  const source = value as Record<string, unknown>
  const numbers: Array<[keyof AnnotationBox, unknown]> = [
    ['x', source.x],
    ['y', source.y],
    ['w', source.w],
    ['h', source.h],
  ]
  for (const [name, raw] of numbers) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) fail('BAD_REQUEST', `anchor.box.${name} must be a finite number`)
  }
  const box: AnnotationBox = { x: source.x as number, y: source.y as number, w: source.w as number, h: source.h as number }
  for (const key of ['x', 'y', 'w', 'h'] as const) {
    if (box[key] < 0 || box[key] > 1) fail('BAD_REQUEST', `anchor.box.${key} must be within 0..1`)
  }
  if (mode === 'point') {
    return { x: box.x, y: box.y, w: 0, h: 0 }
  }
  if (box.w <= 0 || box.h <= 0) fail('BAD_REQUEST', 'region mode needs a non-empty box')
  return box
}

/** 校验落点上下文：选择器与文本都可选，文本裁到 200 字。 */
function normalizeAnchor(value: unknown, mode: AnnotationMode): AnnotationAnchor {
  if (typeof value !== 'object' || value === null) fail('BAD_REQUEST', 'anchor is required')
  const source = value as Record<string, unknown>
  const anchor: AnnotationAnchor = { box: normalizeBox(source.box, mode) }
  if (typeof source.selector === 'string' && source.selector.trim() !== '') {
    anchor.selector = source.selector.trim().slice(0, 300)
  }
  if (typeof source.text === 'string' && source.text.trim() !== '') {
    anchor.text = source.text.trim().slice(0, 200)
  }
  return anchor
}

/**
 * 批注读写服务。
 *
 * @param dataDir - 插件数据根（与工程数据同源）。
 */
export class AnnotationService {
  constructor(private readonly dataDir: string) {}

  private fileOf(projectId: string, page: string): string {
    return join(this.dataDir, 'annotations', `${projectId}-${page.replace(/\.html$/, '')}.json`)
  }

  private assertIds(projectId: unknown, page: unknown): { projectId: string; page: string } {
    if (typeof projectId !== 'string' || !PROJECT_ID_PATTERN.test(projectId)) fail('BAD_REQUEST', 'invalid projectId')
    if (typeof page !== 'string' || !PAGE_NAME.test(page)) fail('BAD_REQUEST', 'invalid page (expect <name>.html)')
    return { projectId, page }
  }

  private async read(projectId: string, page: string): Promise<StoreFile> {
    const stored = await readJsonFile<StoreFile | null>(this.fileOf(projectId, page), null)
    if (stored === null || !Array.isArray(stored.items)) {
      return { projectId, page, nextSeq: 1, items: [] }
    }
    // 文件被手改坏时按"无批注"恢复，序号继续往后走，不覆盖已有编号。
    const nextSeq = typeof stored.nextSeq === 'number' && stored.nextSeq > 0 ? stored.nextSeq : stored.items.length + 1
    return { projectId, page, nextSeq, items: stored.items }
  }

  /**
   * 列出某工程某页的批注。
   *
   * @throws `BAD_REQUEST` — projectId / page 非法。
   */
  async list(projectId: unknown, page: unknown): Promise<AnnotationListView> {
    const ids = this.assertIds(projectId, page)
    const file = await this.read(ids.projectId, ids.page)
    return { projectId: ids.projectId, page: ids.page, items: file.items, nextSeq: file.nextSeq }
  }

  /**
   * 追加一条批注（一次点击即一条）。
   *
   * @throws `BAD_REQUEST` — 模式/几何/说明非法。
   */
  async create(input: {
    projectId: unknown
    page: unknown
    mode: unknown
    anchor: unknown
    note?: unknown
  }): Promise<Annotation> {
    const ids = this.assertIds(input.projectId, input.page)
    const mode = input.mode
    if (typeof mode !== 'string' || !(ANNOTATION_MODES as readonly string[]).includes(mode)) {
      fail('BAD_REQUEST', `mode must be one of ${ANNOTATION_MODES.join(' / ')}`)
    }
    const annotation: Annotation = {
      id: `a-${String(Date.now())}-${Math.random().toString(36).slice(2, 8)}`,
      seq: 0,
      projectId: ids.projectId,
      page: ids.page,
      mode: mode as AnnotationMode,
      anchor: normalizeAnchor(input.anchor, mode as AnnotationMode),
      note: normalizeNote(input.note),
      createdAt: new Date().toISOString(),
    }
    const file = await this.read(ids.projectId, ids.page)
    annotation.seq = file.nextSeq
    file.nextSeq += 1
    file.items.push(annotation)
    // 超出上界丢最旧；编号不回收，确保已贴出的徽标不会指向另一条。
    if (file.items.length > ANNOTATION_MAX) file.items = file.items.slice(file.items.length - ANNOTATION_MAX)
    await writeJsonAtomic(this.fileOf(ids.projectId, ids.page), file)
    return annotation
  }

  /**
   * 删除一条批注。
   *
   * @throws `BAD_REQUEST` — id 非法；`NOT_FOUND` — 该页没有这条。
   */
  async remove(projectId: unknown, page: unknown, id: unknown): Promise<{ removed: boolean; nextSeq: number }> {
    const ids = this.assertIds(projectId, page)
    if (typeof id !== 'string' || id.trim() === '') fail('BAD_REQUEST', 'id is required')
    const file = await this.read(ids.projectId, ids.page)
    const index = file.items.findIndex(item => item.id === id)
    if (index === -1) fail('NOT_FOUND', `annotation not found: ${id}`)
    file.items.splice(index, 1)
    await writeJsonAtomic(this.fileOf(ids.projectId, ids.page), file)
    return { removed: true, nextSeq: file.nextSeq }
  }

  /**
   * 补写/修改一条批注的说明。
   *
   * 落点与编号不可改：它们已经被贴在页面上了，改坐标会让徽标"跳位"。
   *
   * @throws `BAD_REQUEST` — id/说明非法；`NOT_FOUND` — 该页没有这条。
   */
  async updateNote(input: {
    projectId: unknown
    page: unknown
    id: unknown
    note: unknown
  }): Promise<Annotation> {
    const ids = this.assertIds(input.projectId, input.page)
    if (typeof input.id !== 'string' || input.id.trim() === '') fail('BAD_REQUEST', 'id is required')
    const note = normalizeNote(input.note)
    const file = await this.read(ids.projectId, ids.page)
    const index = file.items.findIndex(item => item.id === input.id)
    if (index === -1) fail('NOT_FOUND', `annotation not found: ${input.id}`)
    const current = file.items[index] as Annotation
    const next: Annotation = { ...current, note }
    file.items[index] = next
    await writeJsonAtomic(this.fileOf(ids.projectId, ids.page), file)
    return next
  }
}
