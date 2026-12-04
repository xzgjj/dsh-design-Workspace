/**
 * API 路径拼装（P31-B）。
 *
 * 前缀只在 `contract.ts` 里定义一次；这里是"前缀 + 段"的唯一拼法。
 * Client、共享纯逻辑与 Host 转发层都从这里取，避免 `/des-design/api/...`
 * 字面量散落到二十几个文件里——那种散落改一处漏一处，且没法被类型检查抓住。
 */

import { API_PREFIX } from './contract.js'

export { API_PREFIX }

/** vendor（REA）端点统一转发到 `/rea` 下，客户端只认这一个前缀。 */
export const REA_PREFIX = `${API_PREFIX}/rea` as const

/**
 * 拼一条 API 路径。
 *
 * 调用方给的是"前缀之后"的那一段，带不带前导斜杠都行，拼出来的形状恒定。
 */
export function apiPath(path: string): string {
  if (path.length === 0) return API_PREFIX
  return `${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * 工程产物直出路径（`/projects/:id/page/:file`）。
 *
 * 网页工位预览与浏览器面板都要拼这条，两处各写一份迟早出现一处忘了编码。
 */
export function projectPagePath(projectId: string, page: string): string {
  return `${apiPath('/projects')}/${encodeURIComponent(projectId)}/page/${encodeURIComponent(page)}`
}
