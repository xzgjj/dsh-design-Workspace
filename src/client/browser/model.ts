/**
 * 浏览器面板的纯逻辑（P26）。
 *
 * 这里只放"可验证、无副作用"的判定：地址归一到工程页 / 外部页 / 非法，
 * 缩放步进与夹紧，空白态判断，工程页直出地址。DOM、React、HTTP 都不进本文件，
 * 单测可以直接 import 这一份产物（`lib/browser-model.js`）。
 *
 * 缩放（zoom）与批注坐标的关系是硬约束：`anno-geometry` 用同一因子把
 * 父窗口坐标换算回 iframe 文档坐标，缩放后落点才不会漂移。
 */

import { projectPagePath } from '../../shared/api-paths.js'

/** 地址判定的三类结果：工程页 / 外部页 / 非法。 */
export const ADDRESS_KINDS = ['page', 'external', 'invalid'] as const
export type AddressKind = (typeof ADDRESS_KINDS)[number]

/** 地址输入解析结果。`url` 只在 kind 为 page/external 时非空。 */
export interface Address {
  kind: AddressKind
  url: string
}

/** 浏览器要展示的一页；工程页带 id 与文件名，便于批注归档。 */
export interface BrowserRequest {
  projectId: string
  page: string
  title: string
  /** iframe 的 src；工程页是同源直出地址。 */
  url: string
  /** 内联页面（示例）：有值时用 srcdoc，不再请求 url。 */
  html?: string
}

/** 缩放上下限与默认值（N-53）。 */
export const ZOOM_MIN = 0.6
export const ZOOM_MAX = 1.5
export const ZOOM_DEFAULT = 1
export const ZOOM_STEP = 0.1

/** 停靠列宽度：浏览器默认 44%，夹在 320–720 px（N-54）。 */
export const DOCK_RATIO = 0.44
export const DOCK_MIN_PX = 320
export const DOCK_MAX_PX = 720
/** 工作区列固定 238px（当前 340px 的 70%），四个工位共用；下限放宽到 220。 */
export const WORKSPACE_WIDTH_PX = 238
export const WORKSPACE_MIN_PX = 220

/** 工程页直出路径；与 host 的 `page-assets` 路由一致。 */
export function pageUrlOf(projectId: string, page: string): string {
  return projectPagePath(projectId, page)
}

/** 打开某个工程当前页的请求对象；标题只用于页签，不参与路由。 */
export function pageRequestOf(projectId: string, title = '网页预览', page = 'page.html'): BrowserRequest {
  return { projectId, page, title, url: pageUrlOf(projectId, page) }
}

/** 生成结果给的是绝对文件路径；路由只认文件名，这里取最后一段并兜底 page.html。 */
export function pageNameOf(primary: string | null): string {
  if (primary === null) return 'page.html'
  const name = primary.replace(/\\/gu, '/').split('/').pop()?.trim() ?? ''
  return name === '' ? 'page.html' : name
}

/** 输入是否为空（去空白后）；空串是 invalid，不是 external。 */
function blank(text: string): boolean {
  return text.trim() === ''
}

/**
 * 解析地址栏输入。
 *
 * - `http(s)://…` → external（跨源只读，不建立批注）；
 * - `/…` → page（同源路径，允许批注；`//` 视为非法，避免协议相对地址）；
 * - 其它（含空串）→ invalid，调用方保留原页面并显示错误。
 */
export function resolveAddress(text: string): Address {
  const value = text.trim()
  if (blank(value)) return { kind: 'invalid', url: '' }
  if (/^https?:\/\//iu.test(value)) return { kind: 'external', url: value }
  if (value.startsWith('/') && !value.startsWith('//')) return { kind: 'page', url: value }
  return { kind: 'invalid', url: '' }
}

/** 没有请求即空白态：不挂 iframe，不用示例页冒充内容。 */
export function isBlank(request: BrowserRequest | null): boolean {
  return request === null
}

/** 缩放保留两位小数，避免 0.1 累加出 0.30000000000000004。 */
function roundZoom(value: number): number {
  return Math.round(value * 100) / 100
}

/** 按步进调整缩放，并夹在 0.6–1.5；非法输入回落到默认 1。 */
export function stepZoom(value: number, delta: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(delta)) return ZOOM_DEFAULT
  const next = roundZoom(value + delta)
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next))
}

/** 缩放百分比文案：1 → "100%"，0.75 → "75%"。 */
export function zoomPercent(value: number): string {
  return `${String(Math.round(stepZoom(value, 0) * 100))}%`
}

/** 解析持久化的缩放；非法/越界回落到 100%。 */
export function parseZoom(raw: string | null): number {
  if (raw === null || raw.trim() === '') return ZOOM_DEFAULT
  const value = Number(raw)
  return Number.isFinite(value) ? stepZoom(value, 0) : ZOOM_DEFAULT
}

/** iframe 的缩放样式：先补偿尺寸再缩放，保证任意比例都铺满可滚动区域。 */
export function zoomFrameStyle(value: number): Record<string, string> {
  const zoom = stepZoom(value, 0)
  const inverse = `${String(100 / Math.min(1, zoom))}%`
  return {
    width: inverse,
    height: inverse,
    transform: `scale(${String(zoom)})`,
    transformOrigin: '0 0',
  }
}

/**
 * 停靠列宽度夹紧。
 *
 * `total` 是停靠层可用宽度；左列至少保留 `min`（浏览器 320，工作区 220），
 * 所以上限取 `min(DOCK_MAX_PX, total - min)`。总宽不足两个最小值时返回 0，
 * 调用方据此退化为覆盖模式（`overlay`），不产生负宽度。
 */
export function clampWidth(px: number, total: number, min: number = DOCK_MIN_PX): number {
  if (!Number.isFinite(px) || !Number.isFinite(total) || total <= 0) return 0
  const max = Math.min(DOCK_MAX_PX, total - min)
  if (max < min) return 0
  return Math.min(max, Math.max(min, Math.round(px)))
}

/** 默认宽度：44%，并按可用宽度夹紧。 */
export function defaultWidth(total: number): number {
  return clampWidth(total * DOCK_RATIO, total)
}

/** 地址栏展示文本：工程页显示标题 + 文件名，外部页原样。 */
export function addressLabel(request: BrowserRequest | null, externalUrl: string): string {
  if (externalUrl !== '') return externalUrl
  if (request === null) return ''
  if (request.html !== undefined && request.html !== '') return `${request.title}（内联示例）`
  return `${request.title} · ${request.page}`
}
