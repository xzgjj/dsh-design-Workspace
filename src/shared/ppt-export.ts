/**
 * 导出产物的格式归一（P27-5）：只认扩展名，不靠文件名猜。
 *
 * 引擎一次导出可能给 html / pptx / json 三件，也可能只给其中两件；
 * 面板要如实标出"哪一格式没产出"，而不是笼统说"已导出 N 个文件"。
 */

export type ExportFormat = 'html' | 'pptx' | 'json' | 'other'

/** 面板固定按这个顺序展示三种格式，缺哪件就标哪件。 */
export const EXPORT_FORMATS: ExportFormat[] = ['html', 'pptx', 'json']

const FORMAT_LABEL: Record<ExportFormat, string> = {
  html: 'HTML 网页',
  pptx: 'PPTX 文稿',
  json: 'JSON 结构',
  other: '其它文件',
}

/**
 * 按扩展名判格式。
 *
 * @param name - 产物文件名（可含路径）。
 */
export function formatOf(name: string): ExportFormat {
  const ext = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? ''
  if (ext === 'html' || ext === 'htm') return 'html'
  if (ext === 'pptx') return 'pptx'
  if (ext === 'json') return 'json'
  return 'other'
}

/** 三件里缺哪几件；全齐时返回空数组。 */
export function missingFormats(files: Array<{ name: string }>): ExportFormat[] {
  const got = new Set(files.map(file => formatOf(file.name)))
  return EXPORT_FORMATS.filter(format => !got.has(format))
}

/** 字节数转人读；小于 1KB 仍按 B 显示，避免显示成 0.0KB。 */
export function sizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * 一件产物展示成一行：格式名 + 文件名 + 体积。
 *
 * @param file - 产物记录。
 */
export function artifactLine(file: { name: string; bytes: number }): { format: ExportFormat; label: string; size: string } {
  const format = formatOf(file.name)
  return { format, label: FORMAT_LABEL[format], size: sizeLabel(file.bytes) }
}

/** 格式中文名；面板与 CLI 共用一份，避免两处写不同文案。 */
export function formatLabel(format: ExportFormat): string {
  return FORMAT_LABEL[format]
}
