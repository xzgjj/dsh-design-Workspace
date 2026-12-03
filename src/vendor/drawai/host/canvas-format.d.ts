/**
 * drawai 画布文档编解码（vendor `canvas-format.js`）的类型面。
 *
 * 只声明本插件真正调用的导出；`doc` 保持 `unknown` —— 画布文档的形状归 drawai 管，
 * 宿主服务不复制它的模型（复制一份就会两边漂移）。
 */

export const CANVAS_SCHEMA_VERSION: number

export interface ParsedCanvas {
  doc: Record<string, unknown>
  notes: unknown[]
  pageCount: number
  pageIndex: number
  pageNames: string[]
  pageId: string
  pageIds: string[]
}

export interface AppliedCanvas {
  text: string
  dropped: string[]
}

export function isCanvasPath(path: string): boolean
export function isNativeCanvasPath(path: string): boolean
export function nativeCanvasPath(path: string): string

export function parseCanvas(text: string, options?: { page?: number }): ParsedCanvas
export function applyCanvas(text: string, doc: unknown, options?: { page?: number }): AppliedCanvas
export function buildCanvas(doc: unknown, options?: { format?: string; name?: string }): AppliedCanvas
export function migrateMxfile(text: string, sourcePath?: string): string
export function exportCanvasToMxfile(text: string): string
export function forkNativeCanvas(text: string): string
