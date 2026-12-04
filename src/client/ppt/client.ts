/**
 * PPT 工位的 HTTP 客户端：只认 `/des-design/api` 的 DTO/SSE，不碰 DOM。
 *
 * 失败一律转成带 `code` 的 `WorkbenchError`，让视图能给出可行动提示；
 * 版本冲突单独保留 `current`，用于"刷新后重试"。
 */

import type { Deck, EngineStatusView, ExportView, FrameCandidate, Slide, WorkbenchProject } from '../../shared/contract.js'
import { API_PREFIX } from '../../shared/api-paths.js'
import type { FetchLike } from '../types.js'
import type { ExportJobView } from '../../shared/jobs.js'

export type { ExportJobView, ExportJobState } from '../../shared/jobs.js'

const API = API_PREFIX

function postBody(value: unknown): Record<string, unknown> {
 return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }
}

import { callJson, WorkbenchError } from '../http.js'

export { WorkbenchError }

/** 运行时样式目录（S3）：主题 / 蓝图 / 范本由引擎给。 */
export interface StyleOption { id: string; name: string; note?: string }
export interface StyleCatalogView {
 available: boolean
 themes: StyleOption[]
 blueprints: StyleOption[]
 templates: StyleOption[]
 reason: string | null
}


/** 工位客户端。 */
export function createPptClient(deps: { fetchImpl: FetchLike }) {
 const create = (title: string): Promise<WorkbenchProject> =>
  callJson<WorkbenchProject>(deps.fetchImpl, `${API}/projects`, postBody({ kind: 'ppt', title }))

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

 /** 统一 op 事务：改主题/版式/密度都走这里，保证撤销可用。 */
 const applyOps = (id: string, baseRevision: number, ops: Array<Record<string, unknown>>): Promise<{ revision: number; affected: string[] }> =>
  callJson<{ revision: number; affected: string[] }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/ops`, postBody({ baseRevision, ops }))

 const adopt = (id: string, frameId: string, baseRevision: number): Promise<{ revision: number }> =>
  callJson<{ revision: number }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/frames/${encodeURIComponent(frameId)}/adopt`, postBody({ baseRevision }))

 const undo = (id: string, baseRevision: number): Promise<{ revision: number }> =>
  callJson<{ revision: number }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/undo`, postBody({ baseRevision }))

 const exportDeck = (id: string, dest = ''): Promise<ExportView> =>
  callJson<ExportView>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/export`, {
   method: 'POST',
   ...(dest === '' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dest }) }),
  })

 const engine = (): Promise<EngineStatusView> => callJson<EngineStatusView>(deps.fetchImpl, `${API}/engine`, { cache: 'no-store' })

 /** S3：读引擎样式目录；不可用时后端返回 available:false，不抛 404。 */
 const styles = (): Promise<StyleCatalogView> => callJson<StyleCatalogView>(deps.fetchImpl, `${API}/engine/styles`, { cache: 'no-store' })

 const preview = async (id: string): Promise<string> => {
  const response = await deps.fetchImpl(`${API}/projects/${encodeURIComponent(id)}/preview`, { cache: 'no-store' })
  if (!response.ok || response.text === undefined) throw new WorkbenchError('PREVIEW_MISSING', '还没有可预览的导出，请先导出')
  return response.text()
 }

 /** S5：旧稿打开（pptx → 工程）。 */
 const importPptx = (path: string, title?: string): Promise<{ meta: { id: string; title: string } }> =>
  callJson<{ meta: { id: string; title: string } }>(deps.fetchImpl, `${API}/projects/import`, postBody({ path, ...(title === undefined ? {} : { title }) }))

 /**
  * 上传导入：文件选择器只给 `File`，没有绝对路径。
  *
  * 同一个入口接 pxxt 与 xlsx/csv/tsv/docx/pdf，由服务端按扩展名分流。
  */
 const uploadImport = (file: File): Promise<{ meta: { id: string; title: string } }> =>
  callJson<{ meta: { id: string; title: string } }>(
   deps.fetchImpl,
   `${API}/projects/import/upload?name=${encodeURIComponent(file.name)}`,
   { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file },
  )

 /** S5：异步导出队列。 */
 const enqueueExport = (id: string, dest = ''): Promise<ExportJobView> =>
  callJson<ExportJobView>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/export/jobs`, {
   method: 'POST',
   ...(dest === '' ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dest }) }),
  })

 const exportJob = (id: string, jobId: string): Promise<ExportJobView> =>
  callJson<ExportJobView>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/export/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' })

 const cancelJob = (id: string, jobId: string): Promise<{ canceled: boolean }> =>
  callJson<{ canceled: boolean }>(deps.fetchImpl, `${API}/projects/${encodeURIComponent(id)}/export/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' })

 return { create, load, saveSlide, applyOps, frames, adopt, undo, exportDeck, engine, styles, preview, importPptx, uploadImport, enqueueExport, exportJob, cancelJob }
}

export type PptClient = ReturnType<typeof createPptClient>
