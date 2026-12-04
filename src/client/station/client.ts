/**
 * 三工位 HTTP 客户端：读工程、整体保存载荷、检查与导出。
 *
 * 与 PPT 工位共用 `WorkbenchError`；所有写操作都带 `baseRevision`。
 */

import type { StationPayload, WorkbenchProject } from '../../shared/contract.js'
import { API_PREFIX } from '../../shared/api-paths.js'
import type { FetchLike } from '../types.js'
import { callJson } from '../http.js'

const API = API_PREFIX

/** 工程 + 三工位载荷；详情接口会带回工程目录，供对话绑定工作区。 */
export type StationSnapshot = WorkbenchProject & { payload?: StationPayload; workspace?: string }

/** 创建三工位客户端。 */
export function createStationClient(deps: { fetchImpl: FetchLike }) {
 const load = (id: string): Promise<StationSnapshot> => callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}`, { cache: 'no-store' })

 const save = (id: string, baseRevision: number, payload: StationPayload): Promise<{ revision: number }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/payload`, {
   method: 'PATCH',
   headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ baseRevision, payload }),
  })

 const check = (id: string): Promise<{ ok: boolean; issues: Array<{ level: string; code: string; message: string }> }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/check`, { method: 'POST' })

 const exportStation = (id: string, dest = ''): Promise<{ revision: number; files: Array<{ name: string; path: string; bytes: number }>; issues: Array<{ level: string; message: string }>; degraded: string[] }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/station/export`, {
   method: 'POST',
   ...(dest === '' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dest }) }),
  })

 const create = (kind: 'page' | 'card' | 'text', title: string, payload: StationPayload): Promise<{ meta: { id: string } }> =>
  callJson(deps.fetchImpl, `${API}/projects`, {
   method: 'POST',
   headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ kind, title, payload }),
  })

 /** S1：一句话 brief → 真渲染单页 HTML；缺依赖时返回 degraded，不伪造。 */
 const generate = (id: string, brief: { title?: string; goal?: string; audience?: string; sections?: string[]; styleId?: string }): Promise<{ ok: boolean; revision: number; files: string[]; primary: string | null; degraded: string[] }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/station/generate`, {
   method: 'POST',
   headers: { 'content-type': 'application/json' },
   body: JSON.stringify(brief),
  })

 /** 读渲染出的单页 HTML（没生成过就 null）。 */
 const pagePreview = (id: string): Promise<{ available: boolean; html: string | null; degraded: string[]; reason: string | null }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/station/preview`, { cache: 'no-store' })

 /** 撤销上一步（与 PPT 共用工程撤销语义）。 */
 const undo = (id: string, baseRevision: number): Promise<{ revision: number }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/undo`, {
   method: 'POST',
   headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ baseRevision }),
  })

 return { load, save, check, exportStation, create, generate, pagePreview, undo }
}

export type StationClient = ReturnType<typeof createStationClient>
