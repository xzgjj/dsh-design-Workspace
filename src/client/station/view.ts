/**
 * 三工位页：结构/卡片/文字共用一套壳与保存语义。
 *
 * 页面与卡片自动保存 600ms；文字工位默认不建工程，只有点「存为作品」才落盘。
 */

import type { StationPayload } from '../../shared/contract.js'
import { emptyPayload } from '../../shared/station-payload.js'
import { WEB_SAMPLES, findWebSample } from '../../shared/web-samples.js'
import type { PanelStore } from '../store.js'
import type { ReactApi, Setter, Translate } from '../types.js'
import { ensureInlineComponent } from '../conversation/inline-host.js'
import type { ChatClient } from '../conversation/chat-client.js'
import type { SessionsClient } from '../conversation/sessions.js'
import { useStationWorkspace } from './workspace.js'
import { createExportDialog, exportItemsOf } from '../conversation/export-dialog.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'
import type { StationClient, StationSnapshot } from './client.js'
import { renderCardView, renderGeneratePanel, renderPageView, renderTextView, stationHint, stationTitle } from './content.js'

export interface StationDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: StationClient
 kind: 'page' | 'card' | 'text'
 /**
  * 在宿主右侧栏打开网页预览页签（P7）。缺省表示宿主没有 better-sidebar，
  * 此时按钮不出现，工位内的 iframe 预览照常可用。
  */
 openPreview?: (request: { projectId: string; page?: string; title?: string; url?: string; html?: string }) => boolean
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

/** 自动保存：仅在 page/card 且载荷变化后触发，文字工位不自动建工程。 */
function useStationAutosave(deps: StationDeps, state: ReturnType<typeof useStationProject>, save: () => Promise<void>): void {
 const { project, payload, lastSavedRef } = state
 deps.React.useEffect(() => {
  if (deps.kind === 'text' || project === null) return undefined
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
   await save()
   const result = await deps.client.exportStation(projectId, dest)
   state.setNotice(`已导出 ${result.files.length} 个文件 · ${result.degraded.join(' / ')}`)
  })
 }
 const dialog = dialogOpen && Dialog !== null
  ? deps.React.createElement(Dialog as never, {
    title: `导出${stationTitle(deps.kind)}`,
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


/**
 * 创建三工位组件。
 *
 * @param deps - React、状态仓、HTTP 客户端与工位类型。
 */
function rollbackNotice(revision: number): string {
 return `已撤销 · 回到 R${revision}`
}

/** 生成面板的四个输入；由 hook 的 state 提供，动作函数只读。 */
interface GenForm {
 title: string
 goal: string
 audience: string
 styleId: string
}

/** 生成闭环运行所需的依赖与出口；集中成对象，动作函数就不必抓七八个闭包。 */
interface GenRuntime {
 deps: StationDeps
 projectId: string
 state: ReturnType<typeof useStationProject>
 form: () => GenForm
 setBusy: Setter<boolean>
 setHtml: Setter<string | null>
 setDegraded: Setter<string[]>
}

async function pagePreviewNow(rt: GenRuntime): Promise<void> {
 if (rt.projectId === '') return
 const result = await rt.deps.client.pagePreview(rt.projectId)
 rt.setHtml(result.html)
 rt.setDegraded(result.degraded)
 if (result.html === null) rt.state.setNotice(result.reason ?? '还没有渲染结果，请先生成')
}

/** 打开右侧预览页签；宿主没有右侧栏时返回 false，由调用方决定是否提示。 */
function pageOpenPreview(rt: GenRuntime): boolean {
 if (rt.projectId === '') return false
 const form = rt.form()
 return rt.deps.openPreview?.({ projectId: rt.projectId, page: 'page.html', title: form.title === '' ? '网页预览' : form.title }) ?? false
}

function optionalField(key: 'title' | 'goal' | 'audience', value: string): Record<string, string> {
 return value === '' ? {} : { [key]: value }
}

async function pageGenerateNow(rt: GenRuntime): Promise<void> {
 const form = rt.form()
 if (rt.projectId === '') {
  rt.state.setNotice('先新建一个网页工位工程')
  return
 }
 const web = rt.state.payload.kind === 'page' ? rt.state.payload.web : null
 await runBusy(rt.setBusy, rt.state.fail, async () => {
  const result = await rt.deps.client.generate(rt.projectId, {
   ...optionalField('title', form.title),
   ...optionalField('goal', form.goal),
   ...optionalField('audience', form.audience),
   sections: web?.outline[0]?.sections ?? [],
   styleId: form.styleId,
  })
  rt.setDegraded(result.degraded)
  const done = `已生成 ${result.primary ?? 'page.html'} · R${result.revision}`
  const degraded = `已生成 HTML，降级：${result.degraded.join('、')}`
  rt.state.setNotice(result.degraded.length === 0 ? done : degraded)
  await rt.state.reload()
  await pagePreviewNow(rt)
  // 设计好后右侧自动出现浏览器页签；没有右侧栏时静默跳过（工位内预览仍在）。
  pageOpenPreview(rt)
 })
}

async function pageUndoNow(rt: GenRuntime): Promise<void> {
 const project = rt.state.project
 if (project === null) return
 await runBusy(rt.setBusy, rt.state.fail, async () => {
  const result = await rt.deps.client.undo(rt.projectId, project.meta.revision)
  await rt.state.reload()
  rt.state.setNotice(rollbackNotice(result.revision))
 })
}

/** 示例页用固定工程位存批注（`des-sample`），不与真实工程混写。 */
const SAMPLE_PROJECT = 'des-sample'

/** 打开预置样例：走同一页签，用 `meta.html` 内联，不请求页面路由。 */
function openSampleNow(rt: GenRuntime, sampleId: string): boolean {
 const sample = findWebSample(sampleId)
 if (sample === undefined) {
  rt.state.setNotice('示例不存在')
  return false
 }
 const opened = rt.deps.openPreview?.({
  projectId: SAMPLE_PROJECT,
  page: `${sample.id}.html`,
  title: `示例 · ${sample.name}`,
  html: sample.html,
 }) ?? false
 if (!opened) rt.state.setNotice('宿主未装 better-sidebar，无法在右侧打开示例')
 return opened
}

/** S1/S4：网页工位的「改 → 生成 → 预览 → 采用 → 撤销」闭环。 */
function usePageGenerate(deps: StationDeps, projectId: string, state: ReturnType<typeof useStationProject>, save: () => Promise<void>) {
 const React = deps.React
 const [title, setTitle] = React.useState<string>('')
 const [goal, setGoal] = React.useState<string>('')
 const [audience, setAudience] = React.useState<string>('')
 const [styleId, setStyleId] = React.useState<string>('editorial')
 const [busy, setBusy] = React.useState<boolean>(false)
 const [degraded, setDegraded] = React.useState<string[]>([])
 const [html, setHtml] = React.useState<string | null>(null)
 const rt: GenRuntime = {
  deps,
  projectId,
  state,
  form: () => ({ title, goal, audience, styleId }),
  setBusy,
  setHtml,
  setDegraded,
 }

 return {
  title, setTitle, goal, setGoal, audience, setAudience, styleId, setStyleId,
  busy, degraded, html,
  samples: WEB_SAMPLES,
  previewNow: () => pagePreviewNow(rt),
  generate: () => pageGenerateNow(rt),
  adopt: save,
  undoNow: () => pageUndoNow(rt),
  openPreviewNow: () => pageOpenPreview(rt),
  openSample: (id: string) => openSampleNow(rt, id),
  canOpenPreview: deps.openPreview !== undefined,
 }
}


function stationBody(deps: StationDeps, state: ReturnType<typeof useStationProject>, gen: ReturnType<typeof usePageGenerate> | null): unknown {
 if (state.payload.kind === 'page') {
  const view = renderPageView(deps.React, state.payload.web, state.selected, state.setSelected, web => state.setPayload({ kind: 'page', web }))
  if (gen === null) return view
  return deps.React.createElement('div', null, renderGeneratePanel(deps.React, gen), view)
 }
 if (state.payload.kind === 'card') return renderCardView(deps.React, state.payload.cards, cards => state.setPayload({ kind: 'card', cards }))
 return renderTextView(deps.React, state.payload.text, text => state.setPayload({ kind: 'text', text }))
}

function saveAsWorkButton(deps: StationDeps, busy: boolean, onSave: () => void, el: (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown): unknown {
 if (deps.kind !== 'text') return null
 return el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: busy, onClick: onSave }, '存为作品')
}

function stationBar(context: {
 deps: StationDeps
 state: ReturnType<typeof useStationProject>
 busy: boolean
 chatOpen: boolean
 workspaceOpen: boolean
 onToggleWorkspace: () => void
 onToggleChat: () => void
 onCheck: () => void
 onExport: () => void
 onSave: () => void
 el: (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown
}): unknown {
 const { deps, state, busy, onCheck, onExport, onSave, el } = context
 return el('div', { className: 'dsd-ppt-bar' },
  el('strong', null, stationTitle(deps.kind)),
  el('span', { className: 'dsd-ppt-rev' }, `R${state.project?.meta.revision ?? 0}`),
  state.notice === '' ? null : el('span', { className: 'dsd-ppt-notice', role: 'status' }, state.notice),
  deps.sessions === undefined
   ? null
   : el('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${context.workspaceOpen ? ' is-active' : ''}`,
      'aria-expanded': String(context.workspaceOpen),
      onClick: context.onToggleWorkspace,
     }, '工作区'),
  deps.chat === undefined
   ? null
   : el('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${context.chatOpen ? ' is-active' : ''}`,
      'aria-pressed': String(context.chatOpen),
      onClick: context.onToggleChat,
     }, context.chatOpen ? '收起对话' : '对话'),
  el('button', { type: 'button', className: 'dsd-btn', disabled: busy, onClick: onCheck }, '检查'),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: busy, onClick: onExport }, '导出'),
  saveAsWorkButton(deps, busy, onSave, el),
 )
}

function renderStation(context: {
 deps: StationDeps
 state: ReturnType<typeof useStationProject>
 saver: ReturnType<typeof useStationSave>
 check: ReturnType<typeof useStationCheck>
 exporter: ReturnType<typeof useStationExport>
 work: ReturnType<typeof useSaveAsWork>
 gen: ReturnType<typeof usePageGenerate> | null
 chatOpen: boolean
 workspaceOpen: boolean
 onToggleWorkspace: () => void
 onToggleChat: () => void
 inline: unknown
 workspacePanel: unknown
}): unknown {
 const { deps, state, saver, check, exporter, work, gen, inline, workspacePanel } = context
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => deps.React.createElement(tag, props ?? null, ...children)
 const busy = saver.busy || check.checkBusy || exporter.exportBusy || (gen?.busy ?? false)
 return el('div', { className: 'dsd-station', 'data-kind': deps.kind, 'data-chat': String(context.chatOpen) },
  stationBar({
   deps, state, busy,
   chatOpen: context.chatOpen,
   workspaceOpen: context.workspaceOpen,
   onToggleWorkspace: context.onToggleWorkspace,
   onToggleChat: context.onToggleChat,
   onCheck: () => void check.runCheck(),
   onExport: () => void exporter.runExport(),
   onSave: () => void work.saveAsWork(),
   el,
  }),
  workspacePanel,
  el('div', { className: 'dsd-station-main' }, stationBody(deps, state, gen)),
  inline,
  exporter.dialog,
  el('p', { className: 'dsd-station-hint' }, stationHint(deps.kind)),
 )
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
  const state = useStationProject(deps, projectId)
  const saver = useStationSave(deps, projectId, state)
  useStationAutosave(deps, state, saver.save)
  const check = useStationCheck(deps, projectId, state)
  const exporter = useStationExport(deps, projectId, state, saver.save, ExportDialog)
  const work = useSaveAsWork(deps, state, saver.busy, saver.setBusy)
  const gen = usePageGenerate(deps, projectId, state, saver.save)
  const [chatOpen, setChatOpen] = deps.React.useState<boolean>(false)
  const workspace = useStationWorkspace(deps)
  const inlineRef = deps.React.useRef<unknown>(null)
  const Inline = ensureInlineComponent(deps, inlineRef)

  const inline = Inline === null || !chatOpen
   ? null
   : deps.React.createElement('div', { className: 'dsd-station-chat' }, deps.React.createElement(Inline, { session: workspace.session, onBusy: workspace.setChatBusy }))

  return renderStation({
   deps, state, saver, check, exporter, work,
   gen: deps.kind === 'page' ? gen : null,
   chatOpen,
   workspaceOpen: workspace.open,
   onToggleWorkspace: workspace.toggle,
   onToggleChat: () => setChatOpen(!chatOpen),
   inline,
   workspacePanel: workspace.panel,
  })
 }
}
