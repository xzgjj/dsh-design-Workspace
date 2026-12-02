/**
 * 三工位 HTTP 客户端：读工程、整体保存载荷、检查与导出。
 *
 * 与 PPT 工位共用 `WorkbenchError`；所有写操作都带 `baseRevision`。
 */

import type { StationPayload, WorkbenchProject } from '../../shared/contract.js'
import type { FetchLike } from '../types.js'
import { callJson } from '../http.js'

const API = '/des-design/api'

/** 工程 + 三工位载荷。 */
export type StationSnapshot = WorkbenchProject & { payload?: StationPayload }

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

 const exportStation = (id: string): Promise<{ revision: number; files: Array<{ name: string; path: string; bytes: number }>; issues: Array<{ level: string; message: string }>; degraded: string[] }> =>
  callJson(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/station/export`, { method: 'POST' })

 const create = (kind: 'page' | 'card' | 'text', title: string, payload: StationPayload): Promise<{ meta: { id: string } }> =>
  callJson(deps.fetchImpl, `${API}/projects`, {
   method: 'POST',
   headers: { 'content-type': 'application/json' },
   body: JSON.stringify({ kind, title, payload }),
  })

 return { load, save, check, exportStation, create }
}

export type StationClient = ReturnType<typeof createStationClient>
