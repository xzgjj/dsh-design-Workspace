/**
 * 实时画面客户端：取"当前 revision 的 deck.html"，做成可给 iframe 用的 blob URL。
 *
 * 单独一层的原因：`/ppt01/projects/:id/frames` 返回 HTML 而不是 JSON，
 * 与工位其他 DTO 接口不是一类；放这里也不污染 `client.ts` 的 JSON 调用。
 */

import type { FetchLike } from '../types.js'
import { apiPath } from '../../shared/api-paths.js'

const BASE = apiPath('/ppt01')

/** 帧 HTML 抽取失败时的可读错误，带上状态码便于界面区分"没权限"与"引擎没出图"。 */
export class FrameError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'FrameError'
  }
}

/**
 * 取当前稿的 HTML。
 *
 * @param fetchImpl - 宿主的 fetch（测试注入）。
 * @param projectId - 工程 id。
 * @throws FrameError `FRAME_MISSING` 非 2xx；`FRAME_EMPTY` 空响应。
 */
export async function fetchFrameHtml(fetchImpl: FetchLike, projectId: string): Promise<string> {
  const response = await fetchImpl(`${BASE}/projects/${encodeURIComponent(projectId)}/frames`, { cache: 'no-store' })
  if (!response.ok) throw new FrameError('FRAME_MISSING', `画面取不到（HTTP ${response.status}）`)
  const html = response.text === undefined ? '' : await response.text()
  if (html.trim() === '') throw new FrameError('FRAME_EMPTY', '画面是空的，引擎可能没出图')
  return html
}

/** 同一份 HTML 只建一个 blob URL；版本变化时由调用方负责回收。 */
export function toBlobUrl(html: string): string {
  return URL.createObjectURL(new Blob([html], { type: 'text/html' }))
}

/** 给 iframe 用的地址：blob + `#slide-N`（引擎自带深链，N 从 1 起）。 */
export function frameSrc(url: string, index: number | null): string {
  if (url === '' || index === null || index < 1) return url
  return `${url}#slide-${index}`
}

/** 自定义风格令牌 → 引擎 HTML 里的 CSS 变量（只允许颜色与字体，避免脚本注入）。 */
export function themeVars(theme: { accent: string; bg: string; fg: string; headingFont: string; bodyFont: string }): Record<string, string> {
  return {
    '--accent': theme.accent,
    '--bg': theme.bg,
    '--fg': theme.fg,
    '--font-heading': theme.headingFont,
    '--font-body': theme.bodyFont,
  }
}
