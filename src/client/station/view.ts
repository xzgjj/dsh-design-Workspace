/**
 * 三工位页：结构/卡片/文字共用一套壳与保存语义。
 *
 * 页面与卡片自动保存 600ms；文字工位默认不建工程，只有点「存为作品」才落盘。
 * P26：右侧停靠列（工作区 / 浏览器）由本文件装配，布局与纯渲染在 `shell.ts` / `dock.ts`。
 */

import { ensureInlineComponent } from '../conversation/inline-host.js'
import type { InlineApi } from '../conversation/inline-types.js'
import { useStationWorkspace } from './workspace.js'
import { createExportDialog } from '../conversation/export-dialog.js'
import { renderCardView, renderTextView } from './content.js'
import { useStationBrowser } from './browser-dock.js'
import { renderStation, renderStationBar } from './shell.js'
import type { StationDeps } from './deps.js'
import { useStationProject, type StationState } from './project-state.js'
import { useSaveAsWork, useStationAutosave, useStationSave } from './save.js'
import { useStationCheck, useStationExport } from './actions.js'
import { useStationChat, useStationPageSync } from './page-sync.js'

export type { StationDeps } from './deps.js'

function stationBody(deps: StationDeps, state: StationState): unknown {
 // 网页工位是对话优先：页面只显示在右侧浏览器，正文不再挂编辑器/生成面板。
 if (state.payload.kind === 'page') return null
 if (state.payload.kind === 'card') return renderCardView(deps.React, state.payload.cards, cards => state.setPayload({ kind: 'card', cards }))
 return renderTextView(deps.React, state.payload.text, text => state.setPayload({ kind: 'text', text }))
}

/** 内联对话、工作区面板与浏览器停靠列；页面同步也随它们一起挂载。 */
function useStationDock(deps: StationDeps, projectId: string, state: StationState, refs: {
 inlineRef: { current: unknown }
 inlineApiRef: { current: InlineApi | null }
 pendingRef: { current: string }
 openChat: () => void
}) {
 const stationKey = deps.kind === 'page' && projectId !== '' ? `page:${projectId}` : deps.kind
 const pageWorkspace = state.project?.workspace
 const Inline = ensureInlineComponent({
  ...deps,
  stationKey,
  ...(pageWorkspace === undefined || pageWorkspace === '' ? {} : { workspace: pageWorkspace }),
 }, refs.inlineRef)
 const workspace = useStationWorkspace({
  ...deps,
  embedded: true,
  ...(deps.kind === 'page' ? { onProject: (id: string | null) => deps.store.setSelectedProject(id) } : {}),
  ...(pageWorkspace === undefined || pageWorkspace === '' ? {} : { projectWorkspace: pageWorkspace }),
 })
 const browser = useStationBrowser({
  React: deps.React,
  t: deps.t,
  kind: deps.kind,
  fetchImpl: deps.fetchImpl,
  ...(deps.chat === undefined ? {} : { chat: deps.chat }),
  ...(deps.sessions === undefined ? {} : { sessions: deps.sessions }),
  ...(deps.openPreview === undefined ? {} : { openPreview: deps.openPreview }),
  inlineApiRef: refs.inlineApiRef,
  pendingRef: refs.pendingRef,
  openChat: refs.openChat,
  showWorkspace: true,
 }, workspace.panel)
 const autoPage = deps.React.useRef<string>('')
 const pageRevision = deps.React.useRef<number>(0)
 useStationPageSync(deps, projectId, state, browser, { autoPage, pageRevision })
 return { Inline, workspace, browser }
}

interface ShellParts {
 state: StationState
 check: ReturnType<typeof useStationCheck>
 exporter: ReturnType<typeof useStationExport>
 work: ReturnType<typeof useSaveAsWork>
 dock: ReturnType<typeof useStationDock>
 chatOpen: boolean
 setChatOpen: (open: boolean) => void
 inlineApiRef: { current: InlineApi | null }
 inline: unknown
 busy: boolean
}

/** 顶部工具条入参：标题/版本、可达动作与三个开关。 */
function barPropsOf(deps: StationDeps, pageHome: boolean, parts: ShellParts): Parameters<typeof renderStationBar>[0] {
 const { state, dock, check, exporter, work, chatOpen, setChatOpen, inlineApiRef } = parts
 return {
  React: deps.React,
  t: deps.t,
  kind: deps.kind,
  title: state.project?.meta.title ?? '',
  revision: state.project?.meta.revision ?? 0,
  notice: state.notice,
  busy: parts.busy,
  chatOpen,
  workspaceOpen: dock.browser.dock.open && dock.browser.dock.tab === 'workspace',
  canWorkspace: (deps.kind !== 'page' || pageHome) && deps.sessions !== undefined,
  canChat: deps.kind !== 'page' && deps.chat !== undefined,
  canBack: deps.kind !== 'page',
  canSaveAsWork: deps.kind === 'text',
  onBack: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') },
  onToggleWorkspace: () => dock.browser.toggleDock('workspace'),
  onToggleChat: () => {
   if (chatOpen) inlineApiRef.current = null
   setChatOpen(!chatOpen)
  },
  onCheck: () => void check.runCheck(),
  onExport: () => void exporter.runExport(),
  onSaveAsWork: () => void work.saveAsWork(),
 }
}

function stationShellOf(deps: StationDeps, pageHome: boolean, parts: ShellParts): Parameters<typeof renderStation>[0] {
 const dock = parts.dock.browser
 return {
  React: deps.React,
  t: deps.t,
  kind: deps.kind,
  bar: renderStationBar(barPropsOf(deps, pageHome, parts)),
  stage: deps.kind === 'page' ? null : deps.React.createElement('div', { className: 'dsd-station-main' }, stationBody(deps, parts.state)),
  inline: parts.inline,
  dialog: parts.exporter.dialog,
  dock: dock.dockNode,
  rail: dock.rail,
  chatOpen: parts.chatOpen,
  dockOpen: dock.dock.open,
  dockWidth: dock.width,
  bodyRef: dock.bodyRef,
 }
}

/**
 * 创建三工位组件（网页/卡片/文字共用一套壳）。
 *
 * @param deps - React、状态仓、HTTP 客户端与工位类型。
 */
export function createStationWorkbench(deps: StationDeps): unknown {
 const ExportDialog = createExportDialog(deps)
 return function StationWorkbench(): unknown {
  const projectId = deps.store.get().selectedProject ?? ''
  const pageHome = deps.kind === 'page' && projectId === ''
  const state = useStationProject(deps, projectId)
  const saver = useStationSave(deps, projectId, state)
  useStationAutosave(deps, state, saver.save)
  const check = useStationCheck(deps, projectId, state)
  const exporter = useStationExport(deps, projectId, state, saver.save, ExportDialog)
  const work = useSaveAsWork(deps, state, saver.busy, saver.setBusy)
  // 网页是对话优先：左栏常驻对话；卡片/文字保持原来的折叠行为。
  const [chatOpen, setChatOpen] = deps.React.useState<boolean>(deps.kind === 'page')
  const inlineRef = deps.React.useRef<unknown>(null)
  const inlineApiRef = deps.React.useRef<InlineApi | null>(null)
  const pendingRef = deps.React.useRef<string>('')
  const dock = useStationDock(deps, projectId, state, { inlineRef, inlineApiRef, pendingRef, openChat: () => setChatOpen(true) })
  const inline = useStationChat(deps, { Inline: dock.Inline, chatOpen, projectId, project: state.project, workspace: dock.workspace, inlineApiRef, pendingRef })
  const busy = saver.busy || check.checkBusy || exporter.exportBusy
  return renderStation(stationShellOf(deps, pageHome, { state, check, exporter, work, dock, chatOpen, setChatOpen, inlineApiRef, inline, busy }))
 }
}
