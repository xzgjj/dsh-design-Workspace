/**
 * 文件引用与拖放的客户端。
 *
 * 三条动作：列目录（`@` 候选 / 附件面板）、列根（桌面与盘符）、导入拖入文件。
 * 绝对路径只由宿主给出，界面不拼路径，避免跨平台差异。
 */

import type { FetchLike } from '../types.js'
import { REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

/** 目录条目（只保留渲染需要的字段）。 */
export interface DirEntryView {
  name: string
  path: string
  isDirectory: boolean
  sizeBytes: number | null
}

/** 目录视图。 */
export interface DirView {
  dir: string
  parent: string | null
  entries: DirEntryView[]
  truncated: boolean
}

/** 一个可选根（盘符或桌面）。 */
export interface DriveView {
  name: string
  path: string
  kind: 'drive' | 'desktop'
}

/** 导入结果。 */
export interface ImportedFileView {
  path: string
  name: string
  bytes: number
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function normalizeDir(value: unknown): DirView {
  const source = record(value)
  const entries: DirEntryView[] = []
  for (const item of Array.isArray(source.entries) ? source.entries : []) {
    const entry = record(item)
    const name = str(entry.name)
    const path = str(entry.path)
    if (name === '' || path === '') continue
    entries.push({
      name,
      path,
      isDirectory: entry.isDirectory === true,
      sizeBytes: typeof entry.sizeBytes === 'number' ? entry.sizeBytes : null,
    })
  }
  return {
    dir: str(source.dir),
    parent: typeof source.parent === 'string' ? source.parent : null,
    entries,
    truncated: source.truncated === true,
  }
}

/** 文件客户端。 */
export interface FilesClient {
  drives(): Promise<DriveView[]>
  list(dir: string): Promise<DirView>
  importFile(name: string, base64: string): Promise<ImportedFileView>
}

/**
 * 创建文件客户端。
 *
 * @param deps.fetchImpl - 宿主或测试注入的 fetch。
 */
export function createFilesClient(deps: { fetchImpl: FetchLike }): FilesClient {
  const drives = async (): Promise<DriveView[]> => {
    const response = await deps.fetchImpl(`${PREFIX}/drives`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`drives ${response.status}`)
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('drives payload is not ok')
    const data = record(payload.data)
    const rows: DriveView[] = []
    if (data.desktop !== null && typeof data.desktop === 'object') {
      const desktop = record(data.desktop)
      if (str(desktop.path) !== '') rows.push({ name: str(desktop.name, '桌面'), path: str(desktop.path), kind: 'desktop' })
    }
    for (const item of Array.isArray(data.drives) ? data.drives : []) {
      const drive = record(item)
      if (str(drive.path) === '') continue
      rows.push({ name: str(drive.name, str(drive.path)), path: str(drive.path), kind: 'drive' })
    }
    return rows
  }

  const list = async (dir: string): Promise<DirView> => {
    const response = await deps.fetchImpl(`${PREFIX}/tree?dir=${encodeURIComponent(dir)}`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`tree ${response.status}`)
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('tree payload is not ok')
    return normalizeDir(payload.data)
  }

  const importFile = async (name: string, base64: string): Promise<ImportedFileView> => {
    const response = await deps.fetchImpl(`${PREFIX}/files/import`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, data: base64 }),
    })
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
      throw new Error(body?.error?.message ?? `import ${response.status}`)
    }
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    if (payload?.ok !== true) throw new Error('import payload is not ok')
    const data = record(payload.data)
    return { path: str(data.path), name: str(data.name, name), bytes: typeof data.bytes === 'number' ? data.bytes : 0 }
  }

  return { drives, list, importFile }
}

/**
 * 把浏览器 `File` 读成 base64（不带 `data:` 前缀）。
 *
 * 只接受 `FileReader` 可用的环境；读取失败时抛错，由调用方逐个报错。
 */
export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error(`读取失败：${file.name}`))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const comma = result.indexOf(',')
      resolve(comma === -1 ? result : result.slice(comma + 1))
    }
    reader.readAsDataURL(file)
  })
}

/** 单个拖入文件的大小上限，与宿主一致（64 MiB）。 */
export const MAX_DROP_FILE_BYTES = 64 * 1024 * 1024
