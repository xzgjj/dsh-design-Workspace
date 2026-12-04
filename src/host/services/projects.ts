/**
 * 工程业务层：参数语义、错误码与事务编排；路由只做 HTTP 解析。
 *
 * 仓储抛出的字符串前缀错误在这里统一翻译成 `DesDesignError`，
 * 避免 `PROJECT_NOT_FOUND:des-x` 这种内部细节漏到客户端。
 */

import type { Aspect, Deck, Op, ProjectKind, ProjectSource, Slide } from '../../shared/contract.js'
import { access, stat } from 'node:fs/promises'
import { constants } from 'node:fs'
import { validateOps } from '../../shared/ops-validate.js'
import { emptyPayload, validateStationPayload } from '../../shared/station-payload.js'
import { isRecord } from '../../shared/guards.js'
import { DesDesignError } from '../errors.js'
import { listIndex } from '../repository/index-repo.js'
import { assertExportDir } from '../storage/export-dest.js'
import {
  applyProjectOps, createProject, deleteProject, duplicateProject, listHistory,
  patchProject, projectDirectory, readProject, replaceProjectPayload, restoreProject, undoProject,
} from '../repository/project-repo.js'

const KINDS: readonly ProjectKind[] = ['ppt', 'page', 'card', 'text']
const ASPECTS: readonly Aspect[] = ['16:9', '4:5', '1:1']
const SOURCES: readonly ProjectSource[] = ['blank', 'template', 'example', 'clone', 'import']

function fail(error: unknown): never {
  const message = error instanceof Error ? error.message : String(error)
  if (message.startsWith('PROJECT_NOT_FOUND')) throw new DesDesignError('PROJECT_NOT_FOUND', '工程不存在或已删除')
  if (message.startsWith('REVISION_CONFLICT')) {
    const current = message.split(':')[1]
    throw new DesDesignError('REVISION_CONFLICT', current ? `工程已在别处更新（当前 R${current}）` : '版本冲突', { details: { current: Number(current) } })
  }
  if (message.startsWith('OP_UNSUPPORTED')) throw new DesDesignError('OP_UNSUPPORTED', message.slice('OP_UNSUPPORTED:'.length))
  if (message.startsWith('BAD_REQUEST')) throw new DesDesignError('BAD_REQUEST', message.slice('BAD_REQUEST:'.length))
  if (message.startsWith('NOT_FOUND')) throw new DesDesignError('NOT_FOUND', message.slice('NOT_FOUND:'.length))
  throw error
}

function requireString(value: unknown, label: string, max = 120): string {
  if (typeof value !== 'string' || value.trim() === '') throw new DesDesignError('BAD_REQUEST', `${label}不能为空`)
  if (value.length > max) throw new DesDesignError('BAD_REQUEST', `${label}超过 ${max} 字`)
  return value.trim()
}

/** 对话计划落稿时的 deck 上限；与 `Deck` 契约一致，超出按参数错误。 */
const DECK_SLIDE_LIMIT = 80

function parseSlide(value: unknown, index: number): Slide {
  if (!isRecord(value)) throw new DesDesignError('BAD_REQUEST', `第 ${index + 1} 页必须是对象`)
  const title = typeof value.title === 'string' ? value.title : ''
  const layout = typeof value.layout === 'string' && value.layout.trim() !== '' ? value.layout.trim() : 'content'
  const id = typeof value.id === 'string' && value.id.trim() !== '' ? value.id.trim() : `s${index + 1}`
  if (title.length > 300) throw new DesDesignError('BAD_REQUEST', `第 ${index + 1} 页标题超过 300 字`)
  return { ...value, id, layout, title } as Slide
}

/** 只做形状校验：内容正确性交给工位渲染阶段。 */
function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}

function aspectOr(value: unknown): Aspect | undefined {
  return ASPECTS.includes(value as Aspect) ? (value as Aspect) : undefined
}

/** 只做形状校验：内容正确性交给工位渲染阶段。 */
function parseDeckInput(value: unknown): Deck | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new DesDesignError('BAD_REQUEST', 'deck 必须是对象')
  if (!Array.isArray(value.slides) || value.slides.length === 0) throw new DesDesignError('BAD_REQUEST', 'deck.slides 至少一页')
  if (value.slides.length > DECK_SLIDE_LIMIT) throw new DesDesignError('BAD_REQUEST', `deck.slides 最多 ${DECK_SLIDE_LIMIT} 页`)
  const aspect = aspectOr(value.aspect)
  return {
    ...value,
    title: textOr(value.title, '未命名作品'),
    language: textOr(value.language, 'zh-CN'),
    theme: textOr(value.theme, 'default'),
    slides: value.slides.map(parseSlide),
    ...(aspect === undefined ? {} : { aspect }),
  } as Deck
}

function requireRevision(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) throw new DesDesignError('BAD_REQUEST', 'baseRevision 必须是正整数')
  return value as number
}

function requireKind(value: unknown): ProjectKind {
  if (typeof value !== 'string' || !KINDS.includes(value as ProjectKind)) throw new DesDesignError('BAD_REQUEST', 'kind 不合法')
  return value as ProjectKind
}

/** 工程服务；`dataDir` 在构造时固定，测试可指向临时目录。 */
export class ProjectService {
  constructor(
    private readonly dataDir: string,
    /** 读取"新建工程保存根"；省略时沿用 dataDir。 */
    private readonly saveRoot: () => Promise<string> = async () => '',
  ) {}

  /** 校验保存根：空串走默认；非空必须是绝对目录且可写。 */
  private async rootForCreate(): Promise<string | undefined> {
    const root = (await this.saveRoot()).trim()
    if (root === '') return undefined
    const dir = assertExportDir(root)
    const info = await stat(dir).catch(() => null)
    if (info === null || !info.isDirectory()) throw new DesDesignError('BAD_REQUEST', `项目保存位置不是可用目录：${dir}`)
    try {
      await access(dir, constants.W_OK)
    } catch {
      throw new DesDesignError('BAD_REQUEST', `项目保存位置不可写：${dir}`)
    }
    return dir
  }

  /** 列表：类型/关键词/游标。 */
  async list(query: { kind?: string; q?: string; cursor?: string; limit?: string }): Promise<unknown> {
    const kind = query.kind === undefined || query.kind === '' ? undefined : requireKind(query.kind)
    const limit = query.limit === undefined ? undefined : Number(query.limit)
    if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0)) throw new DesDesignError('BAD_REQUEST', 'limit 必须是正整数')
    return listIndex({ dataDir: this.dataDir, kind, q: query.q, cursor: query.cursor, limit })
  }

  /** 新建空白/模板/示例/导入工程。 */
  async create(body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    const kind = requireKind(body.kind)
    const title = body.title === undefined ? '未命名作品' : requireString(body.title, '标题')
    const source = typeof body.source === 'string' && SOURCES.includes(body.source as ProjectSource)
      ? (body.source as ProjectSource)
      : 'blank'
    const deck = parseDeckInput(body.deck)
    const payloadResult = body.payload === undefined
      ? (kind === 'ppt' ? null : { ok: true as const, payload: emptyPayload(kind, title) })
      : validateStationPayload(kind, body.payload)
    if (payloadResult !== null && !payloadResult.ok) throw new DesDesignError(payloadResult.issue.code, payloadResult.issue.message)
    const payload = payloadResult === null ? undefined : payloadResult.payload
    const storageRoot = await this.rootForCreate()
    try {
      return await createProject({
        dataDir: this.dataDir, kind, title, source,
        ...(storageRoot === undefined ? {} : { storageRoot }),
        ...(deck === undefined ? {} : { deck }),
        ...(payload === undefined ? {} : { payload }),
      })
    } catch (error) {
      fail(error)
    }
  }

  /** 读详情；`view` 只允许 meta/full。 */
  async get(id: string, view?: string): Promise<unknown> {
    if (view !== undefined && view !== 'meta' && view !== 'full') throw new DesDesignError('BAD_REQUEST', 'view 只允许 meta/full')
    try {
      const project = await readProject(this.dataDir, id, view === 'meta' ? 'meta' : 'full')
      return { ...project, workspace: projectDirectory(this.dataDir, id) }
    } catch (error) {
      fail(error)
    }
  }

  /** 改标题/主题/母版/画幅/品牌锁。 */
  async patch(id: string, body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    const baseRevision = requireRevision(body.baseRevision)
    const patch: Record<string, unknown> = {}
    if (body.title !== undefined) patch.title = requireString(body.title, '标题')
    if (body.themeId !== undefined) patch.themeId = requireString(body.themeId, 'themeId', 64)
    if (body.masterId !== undefined) patch.masterId = requireString(body.masterId, 'masterId', 64)
    if (body.aspect !== undefined) {
      if (!ASPECTS.includes(body.aspect as Aspect)) throw new DesDesignError('BAD_REQUEST', 'aspect 不合法')
      patch.aspect = body.aspect
    }
    if (body.brandLocked !== undefined) {
      if (typeof body.brandLocked !== 'boolean') throw new DesDesignError('BAD_REQUEST', 'brandLocked 必须是布尔值')
      patch.brandLocked = body.brandLocked
    }
    if (Object.keys(patch).length === 0) throw new DesDesignError('BAD_REQUEST', '没有可更新字段')
    try {
      return await patchProject(this.dataDir, id, patch as never, baseRevision)
    } catch (error) {
      fail(error)
    }
  }

  /** 软删：移入回收站。 */
  async remove(id: string): Promise<unknown> {
    try {
      await deleteProject(this.dataDir, id)
      return { id, deleted: true }
    } catch (error) {
      fail(error)
    }
  }

  /** 复制；可只给标题。 */
  async duplicate(id: string, body: unknown): Promise<unknown> {
    const title = isRecord(body) && typeof body.title === 'string' ? requireString(body.title, '标题') : undefined
    try {
      const storageRoot = await this.rootForCreate()
      return await duplicateProject(this.dataDir, id, title, storageRoot)
    } catch (error) {
      fail(error)
    }
  }

  /** 整体保存三工位载荷（页面/卡片/文字）；校验在前，事务在后。 */
  async savePayload(id: string, body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    const baseRevision = requireRevision(body.baseRevision)
    let meta: { meta: { kind: ProjectKind } }
    try {
      meta = await readProject(this.dataDir, id, 'meta') as { meta: { kind: ProjectKind } }
    } catch (error) {
      fail(error)
    }
    if (meta.meta.kind === 'ppt') throw new DesDesignError('OP_UNSUPPORTED', '演示文稿请走 ops 接口')
    const result = validateStationPayload(meta.meta.kind, body.payload)
    if (!result.ok) throw new DesDesignError(result.issue.code, result.issue.message)
    try {
      return await replaceProjectPayload(this.dataDir, id, baseRevision, result.payload, 'user')
    } catch (error) {
      fail(error)
    }
  }

  /** 应用一批 op：形状校验在前，仓储事务在后。 */
  async applyOps(id: string, body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    const baseRevision = requireRevision(body.baseRevision)
    if (!Array.isArray(body.ops)) throw new DesDesignError('BAD_REQUEST', 'ops 必须是数组')
    const checked = validateOps(body.ops)
    if (!checked.ok) throw new DesDesignError(checked.issue.code, checked.issue.message)
    const actor = body.actor === 'chat' || body.actor === 'system' ? body.actor : 'user'
    try {
      return await applyProjectOps(this.dataDir, id, baseRevision, checked.ops as Op[], actor)
    } catch (error) {
      fail(error)
    }
  }

  /** 撤销上一批。 */
  async undo(id: string, body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    try {
      return await undoProject(this.dataDir, id, requireRevision(body.baseRevision))
    } catch (error) {
      fail(error)
    }
  }

  /** 修订历史。 */
  async history(id: string, limit?: string): Promise<unknown> {
    try {
      return await listHistory(this.dataDir, id, limit === undefined ? 20 : Number(limit))
    } catch (error) {
      fail(error)
    }
  }

  /** 恢复到某个修订。 */
  async restore(id: string, body: unknown): Promise<unknown> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    const revision = requireRevision(body.revision)
    try {
      return await restoreProject(this.dataDir, id, revision)
    } catch (error) {
      fail(error)
    }
  }
}
