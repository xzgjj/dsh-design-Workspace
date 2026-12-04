/**
 * drawai 画布文件存储（P19 建立，P29 补保存闭环）。
 *
 * 按路径多文件：画布不只能跟着工程走。工程画布是其中一个固定位置：
 * `<dataDir>/projects/<id>/canvas/drawai/<name>.drawai`，另有 `last.json` 记住该工程最后打开的那份。
 *
 * 解耦边界：本服务不认识节点/连线，只做「路径校验 → 编解码 → 版本 → 原子写 → 备份」；
 * 文档语义全在 vendor 的 `canvas-format.js`。换存储只改本文件。
 */

import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

import { PROJECT_ID_PATTERN } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'
import { readJsonFile, writeJsonAtomic } from '../storage/atomic.js'
import { LOCKS } from '../storage/lock.js'
import { applyCanvas, buildCanvas, parseCanvas } from '../../vendor/drawai/host/canvas-format.js'

/** 单份画布上限；超过直接 413，不写半截文件。 */
const DOC_MAX_BYTES = 64 * 1024 * 1024

/** 保存位置记录文件（换位置不改插件设置，避免动 settings 的白名单）。 */
const ROOT_FILE = 'canvas-root.json'

/** 每个工程"最后打开的那份画布"，存在工程目录下，跟着工程走。 */
const LAST_FILE = 'last.json'

/** 与 drawai 一致的 revision 算法：sha256 前 12 位，只认内容。 */
function contentHash(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 12)
}

/** 读结果的领域形状（路由再翻成 drawai 协议）。 */
export interface CanvasRead {
  exists: boolean
  revision: string
  doc?: Record<string, unknown>
  notes?: unknown[]
}

/** 写参数；`createOnly` 是"另存为"的语义：目标已存在就如实报，不覆盖。 */
export interface CanvasWrite {
  doc: unknown
  page?: number
  baseRevision: string
  createOnly?: boolean
}

/** 写结果：`exists` 只可能来自 `createOnly`。 */
export type CanvasSaveResult =
  | { kind: 'saved'; revision: string; dropped: string[]; path: string; bytes: number }
  | { kind: 'exists'; path: string }

/** 画布文件清单：给人看相对路径，给程序用绝对路径做身份。 */
export interface CanvasList {
  files: string[]
  absolute: string[]
}

/** 状态查询结果：读 `.meta.json` + `stat`，不在每次读大文件时重算哈希。 */
export interface CanvasStat {
  exists: boolean
  revision: string
  bytes: number
  mtime: number
  updatedAt: string
  page: number
  canRevert: boolean
  absolute: string
}

/** 元信息文件形状。 */
interface CanvasMeta {
  revision?: string
  updatedAt?: string
  page?: number
}

/**
 * 写临时文件 → 轮换备份 → 原子替换。
 *
 * 顺序刻意如此：新内容先完整写进 tmp，再复制上一版为 `.bak`，最后 rename。
 * 旧实现是"先 copy 再写"，一旦写失败就把 `.bak` 冲成了当前版，回退机会直接丢掉。
 */
async function replaceWithBackup(file: string, text: string, existed: boolean): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
  await writeFile(tmp, text, 'utf8')
  try {
    // 备份失败不该阻断保存：没有 `.bak` 只是少一次回退，不该让用户丢当前改动。
    if (existed) await copyFile(file, `${file}.bak`).catch(() => undefined)
    // Windows 上 rename 不覆盖已存在文件；删目标再改名，仍是整文件替换。
    await rm(file, { force: true })
    await rename(tmp, file)
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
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

  /** 工程画布目录。 */
  projectDir(projectId: string): string {
    if (!PROJECT_ID_PATTERN.test(projectId)) throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')
    return join(this.dataDir, 'projects', projectId, 'canvas', 'drawai')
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

  /** 工程画布的固定路径（没有 `last.json` 时的默认目标）。 */
  projectPath(projectId: string): string {
    return join(this.projectDir(projectId), 'document.drawai')
  }

  /** 该工程最后打开的那份画布；没有记录、越界或文件已不在，都退回默认路径。 */
  async lastPath(projectId: string): Promise<string> {
    const saved = await readJsonFile<{ path?: string }>(join(this.projectDir(projectId), LAST_FILE), {})
    if (typeof saved.path !== 'string') return this.projectPath(projectId)
    const base = this.projectDir(projectId)
    if (!saved.path.startsWith(base + sep) && !saved.path.startsWith(`${base}/`)) return this.projectPath(projectId)
    const present = await stat(saved.path).then(() => true).catch(() => false)
    return present ? saved.path : this.projectPath(projectId)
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

  /** 文件在不在（不解析内容，给"打开哪一份"用）。 */
  async exists(input: string): Promise<boolean> {
    const file = await this.resolvePath(input)
    return stat(file).then(info => info.isFile()).catch(() => false)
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

  /** 把客户端文档写回落盘；版本不符一律 409，不覆盖。同一路径的读-判-写在进程内串行。 */
  async save(input: string, change: CanvasWrite): Promise<CanvasSaveResult> {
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
    // 同一文件的两个保存请求可能同时到达：不串行的话两次都通过 revision 检查，后写的静默覆盖。
    return LOCKS.run(file, async (): Promise<CanvasSaveResult> => {
      let current = ''
      let existed = true
      try {
        current = await readFile(file, 'utf8')
      } catch {
        existed = false
      }
      if (existed && change.createOnly === true) return { kind: 'exists', path: file }
      if (existed && contentHash(current) !== change.baseRevision) {
        throw new DesDesignError('REVISION_CONFLICT', 'revision conflict')
      }

      const applied = existed ? applyCanvas(current, record, { page }) : buildCanvas(record, { format: 'drawai' })
      const text = applied.text
      const bytes = Buffer.byteLength(text, 'utf8')
      if (bytes > DOC_MAX_BYTES) {
        throw new DesDesignError('PAYLOAD_TOO_LARGE', `画布超过 ${String(DOC_MAX_BYTES / 1024 / 1024)} MiB`)
      }

      await replaceWithBackup(file, text, existed)
      await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(text), updatedAt: new Date().toISOString(), page })
      await this.recordLast(file)
      return { kind: 'saved', revision: contentHash(text), dropped: applied.dropped, path: file, bytes }
    })
  }

  /**
   * 新建：给了工程 id 就落在该工程目录，否则落在当前保存位置。
   *
   * 重名不覆盖，如实报 `exists`。
   */
  async create(name: string, projectId?: string): Promise<{ path: string; exists: boolean }> {
    const clean = String(name).trim()
    if (clean.length === 0) throw new DesDesignError('BAD_REQUEST', '请填一个文件名')
    if (/[\\/]/.test(clean)) throw new DesDesignError('BAD_REQUEST', '文件名不能包含路径分隔符')
    const filename = /\.drawai$/i.test(clean) ? clean : `${clean}.drawai`
    const inProject = typeof projectId === 'string' && PROJECT_ID_PATTERN.test(projectId)
    const base = inProject ? this.projectDir(projectId) : await this.root()
    const file = resolve(base, filename)
    if (!file.startsWith(base + sep)) throw new DesDesignError('BAD_REQUEST', '画布路径越界')

    return LOCKS.run(file, async () => {
      const present = await stat(file).then(() => true).catch(() => false)
      if (present) return { path: file, exists: true }

      const title = filename.replace(/\.drawai$/i, '')
      const empty = {
        version: 2, revision: '', meta: {},
        nodes: [], edges: [],
        layers: [{ id: '1', name: title, visible: true, locked: false }],
      }
      const built = buildCanvas(empty, { format: 'drawai', name: title })
      await replaceWithBackup(file, built.text, false)
      await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(built.text), updatedAt: new Date().toISOString(), page: 0 })
      await this.recordLast(file)
      return { path: file, exists: false }
    })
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
    return LOCKS.run(file, async () => {
      let text = ''
      try {
        text = await readFile(`${file}.bak`, 'utf8')
      } catch {
        throw new DesDesignError('NOT_FOUND', '没有可回退的上一版')
      }
      // 回退也要保住页码：原来把 page 丢成 0，回退后跳到第一页像"退到别的稿子"。
      const meta = await readJsonFile<CanvasMeta>(`${file}.meta.json`, {})
      const page = Number.isInteger(meta.page) && Number(meta.page) >= 0 ? Number(meta.page) : 0
      await replaceWithBackup(file, text, true)
      await writeJsonAtomic(`${file}.meta.json`, { revision: contentHash(text), updatedAt: new Date().toISOString(), page })
      return { revision: contentHash(text), path: file }
    })
  }

  /** 是否有可回退的上一版。 */
  async hasBackup(input: string): Promise<boolean> {
    const file = await this.resolvePath(input)
    return stat(`${file}.bak`).then(() => true).catch(() => false)
  }

  /** 状态：文件在不在、多大、什么时候改的、哪一页、能不能回退。 */
  async status(input: string): Promise<CanvasStat> {
    const file = await this.resolvePath(input)
    const info = await stat(file).catch(() => null)
    const canRevert = await stat(`${file}.bak`).then(() => true).catch(() => false)
    if (info === null || !info.isFile()) {
      return { exists: false, revision: '', bytes: 0, mtime: 0, updatedAt: '', page: 0, canRevert, absolute: file }
    }
    const meta = await readJsonFile<CanvasMeta>(`${file}.meta.json`, {})
    // meta 缺失（比如从别处拷来的文件）才读一次原文补哈希；正常保存路径不重算。
    let revision = typeof meta.revision === 'string' ? meta.revision : ''
    if (revision.length === 0) {
      revision = await readFile(file, 'utf8').then(text => contentHash(text)).catch(() => '')
    }
    return {
      exists: true,
      revision,
      bytes: info.size,
      mtime: info.mtimeMs,
      updatedAt: typeof meta.updatedAt === 'string' ? meta.updatedAt : info.mtime.toISOString(),
      page: Number.isInteger(meta.page) && Number(meta.page) >= 0 ? Number(meta.page) : 0,
      canRevert,
      absolute: file,
    }
  }

  /** 记住"这个工程最后打开的是哪份画布"；不落在工程目录里的文件不记。 */
  async recordLast(file: string): Promise<void> {
    const projectId = projectIdOfPath(this.dataDir, file)
    if (projectId === null) return
    await writeJsonAtomic(join(this.projectDir(projectId), LAST_FILE), {
      path: file,
      updatedAt: new Date().toISOString(),
    }).catch(() => undefined)
  }

  /** 删除一份画布与备份（只给维护/测试用）。 */
  async remove(input: string): Promise<void> {
    const file = await this.resolvePath(input)
    await rm(file, { force: true })
    await rm(`${file}.bak`, { force: true })
    await rm(`${file}.meta.json`, { force: true })
  }
}

/** 从绝对路径反推工程 id；不在 `<dataDir>/projects/<id>/` 下返回 null。 */
export function projectIdOfPath(dataDir: string, file: string): string | null {
  const marker = join(dataDir, 'projects') + sep
  if (!file.startsWith(marker)) return null
  const rest = file.slice(marker.length)
  const id = rest.split(sep)[0] ?? ''
  return PROJECT_ID_PATTERN.test(id) ? id : null
}
