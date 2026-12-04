/**
 * 工作区自定义风格的客户端：列表、新建、改、删。
 *
 * 与 `client.ts` 分文件：风格是"工作区"级而不是"某份稿"级，生命周期不同。
 */

import type { FetchLike } from '../types.js'
import { callJson } from '../http.js'
import { API_PREFIX } from '../../shared/api-paths.js'

const BASE = `${API_PREFIX}/ppt01/themes`

export interface WorkspaceTheme {
  id: string
  name: string
  accent: string
  bg: string
  fg: string
  headingFont: string
  bodyFont: string
  createdAt: number
  updatedAt: number
}

export type ThemeDraft = Omit<WorkspaceTheme, 'id' | 'createdAt' | 'updatedAt'>

/** 默认令牌：新用户点"建一套"时不必先想颜色。 */
export const DEFAULT_THEME: ThemeDraft = {
  name: '工作区风格',
  accent: '#0057B8',
  bg: '#FFFFFF',
  fg: '#0F172A',
  headingFont: '"Inter", "PingFang SC", "Microsoft YaHei", sans-serif',
  bodyFont: '"Inter", "PingFang SC", "Microsoft YaHei", sans-serif',
}

function postBody(value: unknown): Record<string, unknown> {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }
}

export function createThemeClient(deps: { fetchImpl: FetchLike }) {
  const list = (): Promise<WorkspaceTheme[]> =>
    callJson<{ items: WorkspaceTheme[] }>(deps.fetchImpl, BASE, { cache: 'no-store' }).then(result => result.items)
  const create = (draft: ThemeDraft): Promise<WorkspaceTheme> => callJson<WorkspaceTheme>(deps.fetchImpl, BASE, postBody(draft))
  const update = (id: string, draft: ThemeDraft): Promise<WorkspaceTheme> =>
    callJson<WorkspaceTheme>(deps.fetchImpl, `${BASE}/${encodeURIComponent(id)}`, { ...postBody(draft), method: 'PATCH' })
  const remove = (id: string): Promise<{ deleted: boolean }> =>
    callJson<{ deleted: boolean }>(deps.fetchImpl, `${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  return { list, create, update, remove }
}

export type ThemeClient = ReturnType<typeof createThemeClient>
