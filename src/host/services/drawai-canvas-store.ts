/**
 * drawai 画布文件存储（P19）。
 *
 * 从"一个工程一份文档"改成**按路径的多文件**：画布不再只能跟着工程走，
 * 用户可以直接新建、自己选保存位置。工程画布只是其中一个固定位置：
 * `<dataDir>/projects/<id>/canvas/drawai/document.drawai`。
 *
 * 解耦边界：本服务不认识节点/连线，只做「路径校验 → 编解码 → 版本 → 原子写」；
 * 文档语义全在 vendor 的 `canvas-format.js`。换存储只改本文件。
 */

import { copyFile, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { readJsonFile, writeFileAtomic, writeJsonAtomic } from '../storage/atomic.js'
import { applyCanvas, buildCanvas, parseCanvas } from '../../vendor/drawai/host/canvas-format.js'

/** 单份画布上限；超过直接 413，不写半截文件。 */
const DOC_MAX_BYTES = 64 * 1024 * 1024

/** 保存位置记录文件（换位置不改插件设置，避免动 settings 的白名单）。 */
const ROOT_FILE = 'canvas-root.json'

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

/** 画布文件清单：给人看相对路径，给程序用绝对路径做身份。 */
export interface CanvasList {
  files: string[]
  absolute: string[]
}

/**
 * drawai 画布文件服务。
 *
 * @param dataDir - 插件数据根。
 */
export class DrawaiCanvasStore {
  constructor(private readonly dataDir: string) {}

  /** 默认保存位置：`<dataDir>/canvas-files`。 */
  defaultRoot(): string {
    return join(this.dataDir, 'canvas-files')
  }

  /** 当前保存位置（没有记录就用默认值，并确保目录存在）。 */
  async root(): Promise<string> {
    const saved = await readJsonFile<{ root?: string }>(join(this.dataDir, ROOT_FILE), {})
    const dir = typeof saved.root === 'string' && isAbsolute(saved.root) ? saved.root : this.defaultRoot()
    await mkdir(dir, { recursive: true })
    return dir
  }

  /** 换保存位置；目录必须已存在，改完立刻生效。 */
  async setRoot(dir: string): Promise<string> {
    if (!isAbsolute(dir)) throw new DesDesignError('BAD_REQUEST', '保存位置必须是绝对路径')
    const info = await stat(dir).catch(() => null)
    if (info === null || !info.isDirectory()) throw new DesDesignError('BAD_REQUEST', '保存位置不存在或不是目录')
    await writeJsonAtomic(join(this.dataDir, ROOT_FILE), { root: dir })
    return dir
  }

  /** 工程画布的固定路径（画布"跟着工程走"时用它）。 */
  projectPath(projectId: string): string {
    if (!PROJECT_ID_PATTERN.test(projectId)) throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')
    return join(this.dataDir, 'projects', projectId, 'canvas', 'drawai', 'document.drawai')
  }

  /**
   * 路径归一：相对路径按保存位置解析；绝对路径必须在允许范围内。
   *
   * 允许范围只有两处：自定义保存位置、工程画布目录。越界即 400，绝不写出去。
   */
  async resolvePath(input: string): Promise<string> {
    if (typeof input !== 'string' || input.trim().length === 0) throw new DesDesignError('BAD_REQUEST', '缺少画布路径')
    const root = await this.root()
    const projects = join(this.dataDir, 'projects')
    const target = isAbsolute(input) ? resolve(input) : resolve(root, input)
    const inside = [root, projects].some(base => target === base || target.startsWith(base + sep))
    if (!inside) throw new DesDesignError('BAD_REQUEST', '画布路径越界')
    if (!target.toLowerCase().endsWith('.drawai')) throw new DesDesignError('BAD_REQUEST', '只接受 .drawai 文件')
    return target
  }

  /** 读文档；文件不存在是正常路径（首次打开就是空画布）。 */
  async read(input: string): Promise<CanvasRead & { path: string }> {
    const file = await this.resolvePath(input)
    let text = ''
    try {
      text = await readFile(file, 'utf8')
    } catch {
      return { exists: false, revision: '', path: file }
    }
    try {
      const parsed = parseCanvas(text)
      return { exists: true, revision: contentHash(text), doc: parsed.doc, notes: parsed.notes, path: file }
    } catch (error) {
      // 文件在但解不开：这是"文件坏了"，不是"没画过"，必须如实报错。
      throw new DesDesignError('BAD_REQUEST', `画布文档无法解析：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /** 把客户端文档写回落盘；版本不符一律 409，不覆盖。 */
  async save(input: string, change: CanvasWrite): Promise<CanvasSaved & { path: string }> {
    const record = change.doc
    if (typeof record !== 'object' || record === null || Array.isArray(record)) {
      throw new DesDesignError('BAD_REQUEST', '画布文档必须是对象')
    }
    const doc = record as { nodes?: unknown; edges?: unknown }
    if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) {
      throw new DesDesignError('BAD_REQUEST', '画布文档缺少 nodes / edges')
    }

    const file = await this.resolvePath(input)
    const page = Number.isInteger(change.page) && Number(change.page) >= 0 ? Number(change.page) : 0
    let current = ''
    let exists = true
    try {
      current = await readFile(file, 'utf8')
    } catch {
      exists = false
    }
    if (exists && contentHash(current) !== change.baseRevision) {
      throw new DesDesignError('REVISION_CONFLICT', 'revision conflict')
    }

    const applied = exists ? applyCanvas(current, record, { page }) : buildCanvas(record, { format: 'drawai' })
    const text = applied.text
    if (Buffer.byteLength(text, 'utf8') > DOC_MAX_BYTES) {
      throw new DesDesignError('PAYLOAD_TOO_LARGE', `画布超过 ${String(DOC_MAX_BYTES / 1024 / 1024)} MiB`)
    }

    await mkdir(dirname(file), { recursive: true })
    if (exists) await copyFile(file, `${file}.bak`)
    await writeFileAtomic(file, text)
    await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(text), updatedAt: new Date().toISOString(), page })
    return { revision: contentHash(text), dropped: applied.dropped, path: file }
  }

  /** 新建：在当前保存位置落下 `<name>.drawai`；重名不覆盖，如实报 exists。 */
  async create(name: string): Promise<{ path: string; exists: boolean }> {
    const root = await this.root()
    const clean = String(name).trim()
    if (clean.length === 0) throw new DesDesignError('BAD_REQUEST', '请填一个文件名')
    if (/[\\/]/.test(clean)) throw new DesDesignError('BAD_REQUEST', '文件名不能包含路径分隔符')
    const filename = /\.drawai$/i.test(clean) ? clean : `${clean}.drawai`
    const file = resolve(root, filename)
    if (!file.startsWith(root + sep)) throw new DesDesignError('BAD_REQUEST', '画布路径越界')
    const present = await stat(file).then(() => true).catch(() => false)
    if (present) return { path: file, exists: true }

    const title = filename.replace(/\.drawai$/i, '')
    const empty = {
      version: 2, revision: '', meta: {},
      nodes: [], edges: [],
      layers: [{ id: '1', name: title, visible: true, locked: false }],
    }
    const built = buildCanvas(empty, { format: 'drawai', name: title })
    await mkdir(root, { recursive: true })
    await writeFileAtomic(file, built.text)
    await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(built.text), updatedAt: new Date().toISOString(), page: 0 })
    return { path: file, exists: false }
  }

  /** 列当前保存位置下的画布（最多两层，跳过备份与隐藏文件）。 */
  async list(dir?: string): Promise<CanvasList> {
    const root = await this.root()
    const base = typeof dir === 'string' && dir.length > 0 ? resolve(root, dir) : root
    if (!(base === root || base.startsWith(root + sep))) throw new DesDesignError('BAD_REQUEST', '目录越界')
    const files: string[] = []
    const absolute: string[] = []
    const walk = async (current: string, depth: number): Promise<void> => {
      if (depth > 2) return
      const entries = await readdir(current, { withFileTypes: true }).catch(() => [])
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const full = join(current, entry.name)
        if (entry.isDirectory()) await walk(full, depth + 1)
        else if (/\.drawai$/i.test(entry.name)) {
          files.push(relative(root, full).split(sep).join('/'))
          absolute.push(full)
        }
      }
    }
    await walk(base, 0)
    files.sort((a, b) => a.localeCompare(b))
    absolute.sort((a, b) => a.localeCompare(b))
    return { files, absolute }
  }

  /** 回滚到上一版（`.bak`）；没有备份就 404，不造空文档冒充。 */
  async revert(input: string): Promise<{ revision: string; path: string }> {
    const file = await this.resolvePath(input)
    let text = ''
    try {
      text = await readFile(`${file}.bak`, 'utf8')
    } catch {
      throw new DesDesignError('NOT_FOUND', '没有可回退的上一版')
    }
    await writeFileAtomic(file, text)
    await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(text), updatedAt: new Date().toISOString() })
    return { revision: contentHash(text), path: file }
  }

  /** 是否有可回退的上一版。 */
  async hasBackup(input: string): Promise<boolean> {
    const file = await this.resolvePath(input)
    return stat(`${file}.bak`).then(() => true).catch(() => false)
  }

  /** 删除一份画布与备份（只给维护/测试用）。 */
  async remove(input: string): Promise<void> {
    const file = await this.resolvePath(input)
    await rm(file, { force: true })
    await rm(`${file}.bak`, { force: true })
    await rm(`${file}.meta.json`, { force: true })
  }
}
