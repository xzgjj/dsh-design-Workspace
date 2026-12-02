/**
 * PPT 工位的 HTTP 客户端：只认 `/des-design/api` 的 DTO/SSE，不碰 DOM。
 *
 * 失败一律转成带 `code` 的 `WorkbenchError`，让视图能给出可行动提示；
 * 版本冲突单独保留 `current`，用于"刷新后重试"。
 */

import type { Deck, EngineStatusView, ExportView, FrameCandidate, Slide, WorkbenchProject } from '../../shared/contract.js'
import type { FetchLike } from '../types.js'

const API = '/des-design/api'

function postBody(value: unknown): Record<string, unknown> {
 return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }
}

import { callJson, WorkbenchError } from '../http.js'

export { WorkbenchError }
/** 工位客户端。 */
export function createPptClient(deps: { fetchImpl: FetchLike }) {
 const load = (id: string): Promise<WorkbenchProject> =>
  callJson<WorkbenchProject>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}`, { cache: 'no-store' })

 const saveSlide = async (input: { id: string; revision: number; slide: Slide; title: string }): Promise<{ revision: number }> => {
  const patch: Record<string, unknown> = {}
  if (input.slide.items !== undefined) patch.items = input.slide.items
  const ops: Array<Record<string, unknown>> = []
  if (input.title !== input.slide.title) ops.push({ type: 'set-title', slideId: input.slide.id, title: input.title })
  if (Object.keys(patch).length > 0) ops.push({ type: 'update-slide', slideId: input.slide.id, patch })
  if (ops.length === 0) return { revision: input.revision }
  return callJson<{ revision: number }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(input.id)}/ops`, postBody({ baseRevision: input.revision, ops }))
 }

 const frames = (id: string, slideId: string): Promise<FrameCandidate[]> =>
  callJson<{ items: FrameCandidate[] }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/frames`, postBody({ slideId }))
   .then(result => result.items)

 const adopt = (id: string, frameId: string, baseRevision: number): Promise<{ revision: number }> =>
  callJson<{ revision: number }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/frames/${encodeURIComponent(frameId)}/adopt`, postBody({ baseRevision }))

 const undo = (id: string, baseRevision: number): Promise<{ revision: number }> =>
  callJson<{ revision: number }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/undo`, postBody({ baseRevision }))

 const exportDeck = (id: string): Promise<ExportView> =>
  callJson<ExportView>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/export`, { method: 'POST' })

 const engine = (): Promise<EngineStatusView> => callJson<EngineStatusView>(deps.fetchImpl, `${API}/engine`, { cache: 'no-store' })

 const preview = async (id: string): Promise<string> => {
  const response = await deps.fetchImpl(`${API}/projects/${encodeURIComponent(id)}/preview`, { cache: 'no-store' })
  if (!response.ok || response.text === undefined) throw new WorkbenchError('PREVIEW_MISSING', '还没有可预览的导出，请先导出')
  return response.text()
 }

 return { load, saveSlide, frames, adopt, undo, exportDeck, engine, preview }
}

export type PptClient = ReturnType<typeof createPptClient>
