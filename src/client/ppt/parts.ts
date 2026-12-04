/**
 * PPT 工位的装配层：把各 hook 的返回值折成 `render.ts` 需要的入参。
 *
 * 之所以单独一层：`view.ts` 管状态，`render.ts` 管排版，中间这段"字段搬运"
 * 放哪边都会把各自的函数撑大；集中到这里以后两边都只认自己的类型。
 * 本文件只做类型查询与对象拼装，不引入新的副作用。
 */

import type { PptDeps } from './view.js'
import type { usePptProject, usePptSave, usePptFrames, usePptExport, usePptPreview, usePptUndo, usePptDesign, usePptJob } from './view.js'
import type { StyleCatalogView } from './client.js'
import type { PptBarContext, PptGridContext } from './render.js'
import { ensureInlineComponent } from '../conversation/inline-host.js'

/** 工作台各 hook 的返回值；只用于组装函数签名，不参与运行。 */
export interface PptParts {
 state: ReturnType<typeof usePptProject>
 editor: ReturnType<typeof usePptSave>
 frames: ReturnType<typeof usePptFrames>
 actions: ReturnType<typeof usePptExport>
 preview: ReturnType<typeof usePptPreview>
 undo: ReturnType<typeof usePptUndo>
 styles: StyleCatalogView | null
 design: ReturnType<typeof usePptDesign>
 job: ReturnType<typeof usePptJob>
}

export function barInputOf(deps: PptDeps, parts: PptParts, chatOpen: boolean, setChatOpen: (open: boolean) => void, workspaceOpen: boolean, setWorkspaceOpen: (open: boolean) => void): PptBarContext {
 return {
  React: deps.React,
  engine: parts.state.engine,
  revision: parts.state.project?.meta.revision ?? 0,
  notice: parts.state.notice,
  title: parts.state.project?.meta.title ?? '演示文稿',
  onBack: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') },
  onUndo: () => void parts.undo.undoNow(),
  chatOpen,
  hasChat: deps.chat !== undefined,
  workspaceOpen,
  hasWorkspace: deps.sessions !== undefined,
  onToggleWorkspace: () => setWorkspaceOpen(!workspaceOpen),
  onToggleChat: () => setChatOpen(!chatOpen),
 }
}

export function gridInputOf(deps: PptDeps, parts: PptParts): PptGridContext {
 const { state, editor, frames, actions, preview, undo, styles, design, job } = parts
 return {
  React: deps.React,
  project: state.project,
  selectedId: state.selectedId,
  titleDraft: state.titleDraft,
  bodyDraft: state.bodyDraft,
  setSelectedId: state.setSelectedId,
  setTitleDraft: state.setTitleDraft,
  setBodyDraft: state.setBodyDraft,
  editorSave: editor.save,
  editorBusy: editor.busy,
  frames: frames.frames,
  framesBusy: frames.busy,
  makeFrames: frames.makeFrames,
  adopt: frames.adopt,
  exportView: actions.exportView,
  actionsBusy: actions.busy,
  exportNow: actions.exportNow,
  previewUrl: preview.previewUrl,
  previewNow: preview.previewNow,
  closePreview: preview.closePreview,
  undoBusy: undo.busy,
  undoNow: undo.undoNow,
  styles,
  engineOk: state.engine?.ok ?? false,
  slide: design.slide,
  density: design.density,
  designBusy: design.busy,
  applyTheme: design.applyTheme,
  applyLayout: design.applyLayout,
  setDensity: design.setDensity,
  job: job.job,
  startJob: job.start,
  cancelJob: job.cancel,
 }
}

/** 内联对话的组件实例只建一次：每帧新建组件类型会让输入框重挂、丢焦点。 */
export function ensureInlineChat(deps: PptDeps, ref: { current: unknown }): unknown {
 return ensureInlineComponent(deps, ref)
}

/** 工位内的对话条：未展开或没有对话客户端时什么都不渲染。 */
export function chatBlock(deps: PptDeps, Inline: unknown, chatOpen: boolean, session: unknown, onBusy: (busy: boolean) => void): unknown {
 if (!chatOpen || Inline === null) return null
 return deps.React.createElement('div', { className: 'dsd-ppt-chat' }, deps.React.createElement(Inline as never, { session, onBusy }))
}

/** 右侧可遮挡预览抽屉；没有预览地址时不占位。 */
export function previewDrawer(deps: PptDeps, url: string, closePreview: () => void): unknown {
 if (url === '') return null
 const el = deps.React.createElement
 return el('div', { className: 'dsd-ppt-preview' },
  el('div', { className: 'dsd-ppt-preview-head' },
   el('span', null, '导出预览'),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: closePreview }, '关闭'),
  ),
  el('iframe', { title: '导出预览', src: url, sandbox: 'allow-scripts' }),
 )
}
