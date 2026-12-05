/** 建工程：PPT 走 deck，其余三工位走载荷；导入与首屏写回都在这里。 */

import { emptyPayload } from '../shared/station-payload.js'
import type { PptClient } from './ppt/client.js'
import type { StationClient } from './station/client.js'
import type { NewProjectRequest } from './new-project.js'
import type { StageDeps } from './stage-shared.js'

/** 把新项目请求落成载荷：网页记录 brief 与分节，卡片取第一张，文字放原文。 */
function payloadOf(request: NewProjectRequest) {
 const base = emptyPayload(request.kind === 'text' ? 'text' : request.kind === 'ppt' ? 'page' : request.kind, request.title)
 if (base.kind === 'page') {
  return {
   ...base,
   web: {
    ...base.web,
    brief: { title: request.title, goal: request.brief === '' ? undefined : request.brief },
    outline: [{ pageId: 'p1', title: request.title, path: 'index.html', sections: request.outline }],
    style: { ...base.web.style, directionId: request.styleId },
   },
  }
 }
 if (base.kind === 'card') {
  return {
   ...base,
   cards: {
    ...base.cards,
    aspect: (request.aspect === '1:1' || request.aspect === '21:9' ? request.aspect : '3:4') as '3:4' | '1:1' | '21:9',
    cards: [{ id: 'c1', title: request.title, body: request.brief.slice(0, 120), status: 'draft' as const }],
   },
  }
 }
 return { kind: 'text' as const, text: { source: request.brief === '' ? request.outline.join('\n') : request.brief, rewritten: '', segments: [] } }
}

/** 首屏：有蓝本大纲就写进第一张幻灯，标题缺省回落到工程名。 */
async function writeFirstSlide(deps: StageDeps, project: Awaited<ReturnType<PptClient['create']>>, request: NewProjectRequest): Promise<void> {
 const slide = project.deck.slides[0]
 if (slide === undefined || request.outline.length === 0) return
 const [head, ...rest] = request.outline
 const title = head ?? request.title
 await deps.ppt.saveSlide({ id: project.meta.id, revision: project.meta.revision, slide: { ...slide, title, items: rest.map(text => ({ text })) }, title })
}

/** 主题与母版写回：`none`/`default` 表示不覆盖，空清单直接跳过。 */
async function applyPicked(deps: StageDeps, projectId: string, request: NewProjectRequest): Promise<void> {
 const picked = [
  request.themeId !== '' && request.themeId !== 'none' && request.themeId !== 'default'
   ? { type: 'set-theme' as const, themeId: request.themeId, scope: 'deck' as const }
   : null,
  request.templateId !== '' && request.templateId !== 'none'
   ? { type: 'set-master' as const, masterId: request.templateId, scope: 'deck' as const }
   : null,
 ].filter(item => item !== null)
 if (picked.length === 0) return
 const fresh = await deps.ppt.load(projectId)
 await deps.ppt.applyOps(projectId, fresh.meta.revision, picked)
}

/** PPT 建工程：上传导入 / 路径导入 / 从大纲建稿，再补首屏与主题/母版。 */
async function createPptProject(deps: StageDeps, request: NewProjectRequest): Promise<string> {
 if (request.source !== 'blueprint') {
  // 文件选择器只有字节：先上传导入，服务端落临时文件后按扩展名分流。
  if (request.upload !== null) {
   const imported = await deps.ppt.uploadImport(request.upload)
   return imported.meta.id
  }
  if (request.file !== null) {
   const imported = await deps.ppt.importPptx(request.file, request.title)
   return imported.meta.id
  }
 }
 const project = await deps.ppt.create(request.title)
 await writeFirstSlide(deps, project, request)
 await applyPicked(deps, project.meta.id, request)
 return project.meta.id
}

/** 建工程：PPT 走 deck 创建，其余三工位走载荷创建。 */
export async function createFrom(deps: StageDeps, request: NewProjectRequest): Promise<string> {
 if (request.kind === 'ppt') return createPptProject(deps, request)
 const payload = payloadOf(request) as Parameters<StationClient['create']>[2]
 const created = await deps.station.create(request.kind as 'page' | 'card' | 'text', request.title, payload)
 return created.meta.id
}
