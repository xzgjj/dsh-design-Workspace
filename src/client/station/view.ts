/**
 * 三工位页：结构/卡片/文字共用一套壳与保存语义。
 *
 * 页面与卡片自动保存 600ms；文字工位默认不建工程，只有点「存为作品」才落盘。
 * P26：右侧停靠列（工作区 / 浏览器）由本文件装配，布局与纯渲染在 `shell.ts` / `dock.ts`。
 */

import type { StationPayload } from '../../shared/contract.js'
import { emptyPayload } from '../../shared/station-payload.js'
import type { PanelStore } from '../store.js'
import type { FetchLike, ReactApi, Setter, Translate } from '../types.js'
import { ensureInlineComponent } from '../conversation/inline-host.js'
import type { ChatClient } from '../conversation/chat-client.js'
import type { InlineApi } from '../conversation/inline-types.js'
import type { SessionsClient } from '../conversation/sessions.js'
import { useStationWorkspace } from './workspace.js'
import { createExportDialog, exportItemsOf } from '../conversation/export-dialog.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'
import type { StationClient, StationSnapshot } from './client.js'
import { renderCardView, renderTextView } from './content.js'
import { useStationBrowser } from './browser-dock.js'
import { pageRequestOf } from '../browser/model.js'
import { renderStation, renderStationBar } from './shell.js'
import type { OpenPreview } from '../deps.js'

export interface StationDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: StationClient
 kind: 'page' | 'card' | 'text'
 /** 批注读写走宿主 fetch；与工位客户端同一份绑定了接收者的实现。 */
 fetchImpl: FetchLike
 /** 宿主右侧栏的浏览器页签（备通道）；停靠列阅读器不依赖它。 */
 openPreview?: OpenPreview
 /** 工位内联对话：缺省时只显示编辑区，不出「对话」按钮。 */
 chat?: ChatClient
 /** 导出对话框的"选目录"。 */
 sessions?: SessionsClient
}

const AUTOSAVE_MS = 600

/** 载入已有工程；载荷类型不一致时只保留工程正文，不覆盖空载荷。 */
function useStationLoad(deps: StationDeps, projectId: string, handlers: {
 setProject: Setter<StationSnapshot | null>
 setPayload: Setter<StationPayload>
 setSelected: Setter<string>
 lastSavedRef: { current: string }
 setNotice: Setter<string>
}): void {
 deps.React.useEffect(() => {
  if (projectId === '') return undefined
  let alive = true
  void deps.client.load(projectId).then(next => {
   if (!alive) return
   handlers.setProject(next)
   if (next.payload === undefined || next.payload.kind !== deps.kind) return
   handlers.setPayload(next.payload)
   handlers.lastSavedRef.current = JSON.stringify(next.payload)
   if (next.payload.kind === 'page' && next.payload.web.pages[0] !== undefined) handlers.setSelected(next.payload.web.pages[0].id)
  }).catch((error: unknown) => { if (alive) handlers.setNotice(describeError(error)) })
  return () => { alive = false }
 }, [projectId])
}

function useStationProject(deps: StationDeps, projectId: string) {
 const [project, setProject] = deps.React.useState<StationSnapshot | null>(null)
 const [payload, setPayload] = deps.React.useState<StationPayload>(emptyPayload(deps.kind, '未命名作品'))
 const [selected, setSelected] = deps.React.useState<string>('p1')
 const [notice, setNotice] = deps.React.useState<string>('')
 const lastSavedRef = deps.React.useRef<string>('')

 const fail = (error: unknown): void => setNotice(describeError(error))

 const reload = async (): Promise<void> => {
  if (projectId === '') return
  const next = await deps.client.load(projectId)
  setProject(next)
  if (next.payload !== undefined && next.payload.kind === deps.kind) {
   setPayload(next.payload)
   lastSavedRef.current = JSON.stringify(next.payload)
  }
 }

 useStationLoad(deps, projectId, { setProject, setPayload, setSelected, lastSavedRef, setNotice })

 return { project, setProject, payload, setPayload, selected, setSelected, notice, setNotice, fail, lastSavedRef, reload }
}

async function persistStation(deps: StationDeps, projectId: string, project: StationSnapshot, payload: StationPayload, callbacks: {
 setProject: Setter<StationSnapshot | null>
 setNotice: Setter<string>
 lastSavedRef: { current: string }
}): Promise<void> {
 const result = await deps.client.save(projectId, project.meta.revision, payload)
 callbacks.lastSavedRef.current = JSON.stringify(payload)
 callbacks.setProject({ ...project, meta: { ...project.meta, revision: result.revision } })
 callbacks.setNotice(`已保存 · R${result.revision}`)
}

/** 工位状态钩子的返回面；生成闭环单独成文件后仍需同一份类型。 */
export type StationState = ReturnType<typeof useStationProject>

function useStationSave(deps: StationDeps, projectId: string, state: ReturnType<typeof useStationProject>) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const savingRef = deps.React.useRef<boolean>(false)
 const { project, setProject, payload, notice, setNotice, fail, lastSavedRef } = state

 const save = async (): Promise<void> => {
  if (projectId === '' || project === null) {
   setNotice('文字工位先点「存为作品」才会创建工程')
   return
  }
  if (savingRef.current) return
  savingRef.current = true
  await runBusy(setBusy, fail, () => persistStation(deps, projectId, project, payload, { setProject, setNotice, lastSavedRef }))
  savingRef.current = false
 }

 return { busy, save, setBusy, notice }
}

/** 自动保存：card 载荷变化后写盘；网页由模型工具直接写文件，文字默认不建工程。 */
function useStationAutosave(deps: StationDeps, state: ReturnType<typeof useStationProject>, save: () => Promise<void>): void {
 const { project, payload, lastSavedRef } = state
 deps.React.useEffect(() => {
  if (deps.kind === 'page' || deps.kind === 'text' || project === null) return undefined
  if (JSON.stringify(payload) === lastSavedRef.current) return undefined
  const timer = setTimeout(() => void save(), AUTOSAVE_MS)
  return () => clearTimeout(timer)
 }, [payload, project?.meta.revision])
}

function checkMessage(report: { ok: boolean; issues: Array<{ level: string; message: string }> }): string {
 if (report.ok) return '检查通过'
 return report.issues.filter(item => item.level === 'error').map(item => item.message).join('；')
}

/** 网页检查：失败只提示，不阻断编辑。 */
function useStationCheck(deps: StationDeps, projectId: string, state: ReturnType<typeof useStationProject>) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const runCheck = async (): Promise<void> => {
  if (projectId === '') return
  await runBusy(setBusy, state.fail, async () => state.setNotice(checkMessage(await deps.client.check(projectId))))
 }
 return { checkBusy: busy, runCheck }
}

/** 导出：先选地点再保存导出，降级项一并提示。 */
function useStationExport(deps: StationDeps, projectId: string, state: ReturnType<typeof useStationProject>, save: () => Promise<void>, Dialog: unknown) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const [dialogOpen, setDialogOpen] = deps.React.useState<boolean>(false)
 // 点「导出」只开对话框；确认后才保存并落盘。
 const runExport = (): void => {
  if (projectId === '') return
  setDialogOpen(true)
 }
 const confirmExport = async (dest: string): Promise<void> => {
  if (projectId === '') return
  setDialogOpen(false)
  await runBusy(setBusy, state.fail, async () => {
   // 网页没有客户端载荷编辑：模型工具已直接落盘，导出前再 save 会拿旧载荷覆盖新页面。
   if (deps.kind !== 'page') await save()
   const result = await deps.client.exportStation(projectId, dest)
   state.setNotice(`已导出 ${result.files.length} 个文件 · ${result.degraded.join(' / ')}`)
  })
 }
 const dialog = dialogOpen && Dialog !== null
  ? deps.React.createElement(Dialog as never, {
    title: `导出${deps.kind === 'page' ? '网页' : deps.kind === 'card' ? '卡片' : '文字'}`,
    items: exportItemsOf(deps.kind),
    busy,
    pick: (defaultPath: string) => deps.sessions?.pickFolder(defaultPath) ?? Promise.resolve(null),
    onCancel: () => setDialogOpen(false),
    onConfirm: (dest: string) => void confirmExport(dest),
  })
  : null
 return { exportBusy: busy, runExport, dialog }
}


function useSaveAsWork(deps: StationDeps, state: ReturnType<typeof useStationProject>, busy: boolean, setBusy: Setter<boolean>) {
 const { payload, setNotice, fail } = state

 const saveAsWork = async (): Promise<void> => {
  if (deps.kind !== 'text' || payload.kind !== 'text') return
  const title = payload.text.source.split('\n').find((line: string) => line.trim() !== '')?.slice(0, 40) ?? '未命名文字'
  await runBusy(setBusy, fail, async () => {
   const created = await deps.client.create('text', title, payload)
   deps.store.setSelectedProject(created.meta.id)
   setNotice('已存为作品')
  })
 }

 return { busy, saveAsWork }
}


function stationBody(deps: StationDeps, state: ReturnType<typeof useStationProject>): unknown {
 // 网页工位是对话优先：页面只显示在右侧浏览器，正文不再挂编辑器/生成面板。
 if (state.payload.kind === 'page') return null
 if (state.payload.kind === 'card') return renderCardView(deps.React, state.payload.cards, cards => state.setPayload({ kind: 'card', cards }))
 return renderTextView(deps.React, state.payload.text, text => state.setPayload({ kind: 'text', text }))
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
  const stationKey = deps.kind === 'page' && projectId !== '' ? `page:${projectId}` : deps.kind
  const pageWorkspace = state.project?.workspace
  const Inline = ensureInlineComponent({
    ...deps,
    stationKey,
    ...(pageWorkspace === undefined || pageWorkspace === '' ? {} : { workspace: pageWorkspace }),
  }, inlineRef)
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
   inlineApiRef,
   pendingRef,
   openChat: () => setChatOpen(true),
   showWorkspace: true,
  }, workspace.panel)
  const autoPage = deps.React.useRef<string>('')
  const pageRevision = deps.React.useRef<number>(0)

  // 从作品库打开网页工程：不等人点“预览”，直接展开浏览器并加载 page.html。
  deps.React.useEffect(() => {
   if (deps.kind !== 'page' || projectId === '' || state.project === null) return undefined
   if (autoPage.current === projectId) return undefined
   autoPage.current = projectId
   pageRevision.current = state.project.meta.revision
   browser.openPage(pageRequestOf(projectId, state.project.meta.title), { autoOpen: true })
   return undefined
  }, [projectId, state.project?.meta.revision])

  // 模型在对话里改完文件后，工位不需要手动刷新：revision 变了就重载当前页。
  deps.React.useEffect(() => {
   if (deps.kind !== 'page' || projectId === '') return undefined
   let alive = true
   const timer = setInterval(() => {
    void deps.client.load(projectId).then(next => {
     if (!alive || next.meta.revision <= pageRevision.current) return
     pageRevision.current = next.meta.revision
     state.setProject(next)
     if (next.payload?.kind === 'page') state.setPayload(next.payload)
     browser.openPage(pageRequestOf(projectId, next.meta.title), { autoOpen: false })
    }).catch(() => undefined)
   }, 1500)
   return () => { alive = false; clearInterval(timer) }
  }, [projectId, deps.kind])

  const inline = Inline === null || !chatOpen || (deps.kind === 'page' && (projectId === '' || state.project === null))
   ? null
   : deps.React.createElement('div', { className: 'dsd-station-chat' }, deps.React.createElement(Inline, {
      session: workspace.session,
      onBusy: workspace.setChatBusy,
      onReady: (api: InlineApi) => {
       inlineApiRef.current = api
       const pending = pendingRef.current
       // 会话 id 还没回来时先等下一次 onReady，避免把批注发成一个新会话。
       if (pending !== '' && api.conversationId !== '') {
        pendingRef.current = ''
        api.send(pending)
       }
      },
     }))

  const busy = saver.busy || check.checkBusy || exporter.exportBusy
  const bar = renderStationBar({
   React: deps.React,
   t: deps.t,
   kind: deps.kind,
   title: state.project?.meta.title ?? '',
   revision: state.project?.meta.revision ?? 0,
   notice: state.notice,
   busy,
   chatOpen,
   workspaceOpen: browser.dock.open && browser.dock.tab === 'workspace',
   canWorkspace: (deps.kind !== 'page' || pageHome) && deps.sessions !== undefined,
   canChat: deps.kind !== 'page' && deps.chat !== undefined,
   canBack: deps.kind !== 'page',
   canSaveAsWork: deps.kind === 'text',
   onBack: () => { deps.store.setSelectedProject(null); deps.store.setPage('works') },
   onToggleWorkspace: () => browser.toggleDock('workspace'),
   onToggleChat: () => {
    if (chatOpen) inlineApiRef.current = null
    setChatOpen(!chatOpen)
   },
   onCheck: () => void check.runCheck(),
   onExport: () => void exporter.runExport(),
   onSaveAsWork: () => void work.saveAsWork(),
  })

  return renderStation({
   React: deps.React,
   t: deps.t,
   kind: deps.kind,
   bar,
   stage: deps.kind === 'page' ? null : deps.React.createElement('div', { className: 'dsd-station-main' }, stationBody(deps, state)),
   inline,
   dialog: exporter.dialog,
   dock: browser.dockNode,
   rail: browser.rail,
   chatOpen,
   dockOpen: browser.dock.open,
   dockWidth: browser.width,
   bodyRef: browser.bodyRef,
  })
 }
}
