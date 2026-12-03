/**
 * drawai 画布文档存储（P19）。
 *
 * 与旧的内置画布（`canvas-store.ts`，Excalidraw 的 `canvas.json`）并存但互不相干：
 * 这里只认 drawai 的原生格式 `.drawai`（`format:"dsh-drawai"`、`schemaVersion:1`），
 * 原文即真源，索引只有一份 `meta.json`。
 *
 * 解耦边界：本服务不认识节点/连线，只做「字节 → 编解码 → 版本 → 原子写」四件事；
 * 文档语义全部留在 vendor 的 `canvas-format.js`。换存储只改本文件。
 */

import { copyFile, mkdir, readFile, rm, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { readJsonFile, writeFileAtomic, writeJsonAtomic } from '../storage/atomic.js'
import { applyCanvas, buildCanvas, parseCanvas } from '../../vendor/drawai/host/canvas-format.js'

/** 单份画布上限；超过直接 413，不写半截文件。 */
const DOC_MAX_BYTES = 64 * 1024 * 1024

/** 与 drawai 一致的 revision 算法：sha256 前 12 位，只认内容。 */
export function contentHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
}

/** 读结果的领域形状（路由再翻成 drawai 协议）。 */
export interface CanvasRead {
  exists: boolean
  revision: string
  doc?: Record<string, unknown>
  notes?: unknown[]
}

/** 写参数。 */
export interface CanvasWrite {
  doc: unknown
  page?: number
  baseRevision: string
}

/** 写结果。 */
export interface CanvasSaved {
  revision: string
  dropped: string[]
}

/** 画布目录：`<dataDir>/projects/<id>/canvas/drawai/`。 */
function canvasDir(dataDir: string, projectId: string): string {
  if (!PROJECT_ID_PATTERN.test(projectId)) throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')
  return join(dataDir, 'projects', projectId, 'canvas', 'drawai')
}

/** 文档真源路径。 */
export function canvasPathOf(dataDir: string, projectId: string): string {
  return join(canvasDir(dataDir, projectId), 'document.drawai')
}

/**
 * drawai 画布文档服务。
 *
 * @param dataDir - 插件数据根。
 */
export class DrawaiCanvasStore {
  constructor(private readonly dataDir: string) {}

  /** 文档路径（给路由拼 `absolute` 字段）。 */
  pathOf(projectId: string): string {
    return canvasPathOf(this.dataDir, projectId)
  }

  /** 读文档；没有文件是正常路径（首次打开就是空画布）。 */
  async read(projectId: string): Promise<CanvasRead> {
    const file = this.pathOf(projectId)
    let text = ''
    try {
      text = await readFile(file, 'utf8')
    } catch {
      return { exists: false, revision: '' }
    }
    try {
      const parsed = parseCanvas(text)
      return {
        exists: true,
        revision: contentHash(text),
        doc: parsed.doc,
        notes: parsed.notes,
      }
    } catch (error) {
      // 文件在但解不开：这是"文件坏了"，不是"没画过"，必须如实报错。
      throw new DesDesignError('BAD_REQUEST', `画布文档无法解析：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /** 把客户端文档写回落盘；版本不符一律 409，不覆盖。 */
  async save(projectId: string, input: CanvasWrite): Promise<CanvasSaved> {
    const record = input.doc
    if (typeof record !== 'object' || record === null || Array.isArray(record)) {
      throw new DesDesignError('BAD_REQUEST', '画布文档必须是对象')
    }
    const doc = record as { nodes?: unknown; edges?: unknown }
    if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) {
      throw new DesDesignError('BAD_REQUEST', '画布文档缺少 nodes / edges')
    }

    const file = this.pathOf(projectId)
    const page = Number.isInteger(input.page) && Number(input.page) >= 0 ? Number(input.page) : 0
    let current = ''
    let exists = true
    try {
      current = await readFile(file, 'utf8')
    } catch {
      exists = false
    }
    if (exists && contentHash(current) !== input.baseRevision) {
      throw new DesDesignError('REVISION_CONFLICT', 'revision conflict')
    }

    const applied = exists ? applyCanvas(current, record, { page }) : buildCanvas(record, { format: 'drawai' })
    const text = applied.text
    if (Buffer.byteLength(text, 'utf8') > DOC_MAX_BYTES) {
      throw new DesDesignError('PAYLOAD_TOO_LARGE', `画布超过 ${String(DOC_MAX_BYTES / 1024 / 1024)} MiB`)
    }

    await mkdir(canvasDir(this.dataDir, projectId), { recursive: true })
    if (exists) await copyFile(file, `${file}.bak`)
    await writeFileAtomic(file, text)
    await writeJsonAtomic(join(canvasDir(this.dataDir, projectId), 'meta.json'), {
      revision: contentHash(text),
      updatedAt: new Date().toISOString(),
      page,
    })
    return { revision: contentHash(text), dropped: applied.dropped }
  }

  /** 新建：已经存在就复用，不覆盖用户已画的内容。 */
  async create(projectId: string, name: string): Promise<{ path: string; created: boolean }> {
    const file = this.pathOf(projectId)
    const present = await stat(file).then(() => true).catch(() => false)
    if (present) return { path: file, created: false }
    await mkdir(canvasDir(this.dataDir, projectId), { recursive: true })
    const empty = { version: 2, revision: '', meta: {}, nodes: [], edges: [], layers: [{ id: '1', name: name.length > 0 ? name : '第 1 页', visible: true, locked: false }] }
    const built = buildCanvas(empty, { format: 'drawai', name: name.length > 0 ? name : '第 1 页' })
    await writeFileAtomic(file, built.text)
    await writeJsonAtomic(join(canvasDir(this.dataDir, projectId), 'meta.json'), {
      revision: contentHash(built.text),
      updatedAt: new Date().toISOString(),
      page: 0,
    })
    return { path: file, created: true }
  }

  /** 回滚到上一版（`.bak`）；没有备份就 404，不造空文档冒充。 */
  async revert(projectId: string): Promise<{ revision: string }> {
    const file = this.pathOf(projectId)
    const backup = `${file}.bak`
    let text = ''
    try {
      text = await readFile(backup, 'utf8')
    } catch {
      throw new DesDesignError('NOT_FOUND', '没有可回退的上一版')
    }
    await writeFileAtomic(file, text)
    await writeJsonAtomic(join(canvasDir(this.dataDir, projectId), 'meta.json'), {
      revision: contentHash(text),
      updatedAt: new Date().toISOString(),
    })
    return { revision: contentHash(text) }
  }

  /** 删除文档与备份（只给维护/测试用）。 */
  async remove(projectId: string): Promise<void> {
    await rm(canvasDir(this.dataDir, projectId), { recursive: true, force: true })
  }

  /** 是否有可回退的上一版。 */
  async hasBackup(projectId: string): Promise<boolean> {
    return stat(`${this.pathOf(projectId)}.bak`).then(() => true).catch(() => false)
  }

  /** 已画过的页数（`meta.json` 缺字段时按 0 处理，不猜）。 */
  async pageOf(projectId: string): Promise<number> {
    const meta = await readJsonFile<{ page?: number }>(join(canvasDir(this.dataDir, projectId), 'meta.json'), {})
    return typeof meta.page === 'number' ? meta.page : 0
  }
}
