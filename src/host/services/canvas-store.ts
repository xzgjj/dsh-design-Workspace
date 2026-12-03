/**
 * 画布数据（P8）：每个工程一份 `canvas.json`，与工位载荷分开存。
 *
 * 为什么独立文件：Excalidraw 的 `elements` 是外部格式，塞进 `StationPayload`
 * 会把载荷联合类型变成"一半自家、一半别人的"，迁移与校验都会被拖累。
 * 独立文件只受本服务自己的体积与形状约束。
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { DesDesignError } from '../errors.js'
import { PROJECT_ID_PATTERN } from '../../shared/contract.js'

/** 工程 id 规则，与 `projectPath` 同源。 */


/** 单份画布上限；超过直接拒绝，不写半截文件。 */
const CANVAS_MAX_BYTES = 8 * 1024 * 1024

/** 画布文档：Excalidraw 的 elements 数组 + 应用状态快照。 */
export interface CanvasDocument {
  elements: unknown[]
  appState: Record<string, unknown>
  updatedAt?: string
}

/** 工程目录。 */
function projectDir(dataDir: string, projectId: string): string {
  if (!PROJECT_ID_PATTERN.test(projectId)) {
    throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')
  }
  return join(dataDir, 'projects', projectId)
}

/**
 * 画布读写服务。
 *
 * @param dataDir - 数据根。
 */
export class CanvasStore {
  constructor(private readonly dataDir: string) {}

  /** 读画布；没有就返回空文档（首次打开不该报错）。 */
  async read(projectId: string): Promise<CanvasDocument> {
    const file = join(projectDir(this.dataDir, projectId), 'canvas.json')
    try {
      const text = await readFile(file, 'utf8')
      const parsed = JSON.parse(text) as Partial<CanvasDocument>
      return {
        elements: Array.isArray(parsed.elements) ? parsed.elements : [],
        appState: typeof parsed.appState === 'object' && parsed.appState !== null ? parsed.appState : {},
        ...(typeof parsed.updatedAt === 'string' ? { updatedAt: parsed.updatedAt } : {}),
      }
    } catch {
      // 文件不存在是正常路径（还没画过）；其它读错误也落到空文档，
      // 由写路径重新建立，避免"打不开画布"这种死胡同。
      return { elements: [], appState: {} }
    }
  }

  /** 存画布；形状不对或超限直接 400/413，不落盘。 */
  async save(projectId: string, input: unknown): Promise<CanvasDocument> {
    if (typeof input !== 'object' || input === null) {
      throw new DesDesignError('BAD_REQUEST', '画布内容必须是对象')
    }
    const record = input as { elements?: unknown; appState?: unknown }
    if (!Array.isArray(record.elements)) {
      throw new DesDesignError('BAD_REQUEST', 'elements 必须是数组')
    }
    const doc: CanvasDocument = {
      elements: record.elements,
      appState: typeof record.appState === 'object' && record.appState !== null ? (record.appState as Record<string, unknown>) : {},
      updatedAt: new Date().toISOString(),
    }
    const text = JSON.stringify(doc)
    if (Buffer.byteLength(text, 'utf8') > CANVAS_MAX_BYTES) {
      throw new DesDesignError('PAYLOAD_TOO_LARGE', `画布超过 ${String(CANVAS_MAX_BYTES / 1024 / 1024)} MiB`)
    }
    const dir = projectDir(this.dataDir, projectId)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'canvas.json'), text, 'utf8')
    return doc
  }
}
