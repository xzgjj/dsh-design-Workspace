/**
 * PPT 工位页：左侧页轨、中间单页精修、右侧候选与导出。
 *
 * 状态只走 `PptClient`（DTO/HTTP）；组件本身不拼路径、不读文件系统。
 * 自动保存 600ms 防抖，Ctrl/Cmd+S 立即提交；Esc 先退出输入，再关预览。
 */

import type { Deck, EngineStatusView, ExportView, FrameCandidate, Slide, WorkbenchProject } from '../../shared/contract.js'
import type { PanelStore } from '../store.js'
import type { FetchLike, ReactApi, Setter, Translate } from '../types.js'
import type { ExportJobView, PptClient, StyleCatalogView } from './client.js'
import { createInlineChat } from '../conversation/inline.js'
import { useStationWorkspace } from '../station/workspace.js'
import type { ChatClient } from '../conversation/chat-client.js'
import type { SessionsClient } from '../conversation/sessions.js'
import { createExportDialog, exportItemsOf } from '../conversation/export-dialog.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'
import { itemsText, pptBar, pptGrid, slidesOf } from './render.js'
import { barInputOf, chatBlock, ensureInlineChat, gridInputOf, previewDrawer, type PptParts } from './parts.js'

export interface PptDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: PptClient
 /** 实时画面与自定义风格要走 fetch（不是 JSON DTO 那一套）。 */
 fetchImpl: FetchLike
 /** 工位内联对话：缺省时不出「对话」按钮，编辑功能不受影响。 */
 chat?: ChatClient
 /** 导出对话框的"选目录"。 */
 sessions?: SessionsClient
}

const AUTOSAVE_MS = 600

function fillDrafts(project: WorkbenchProject, slide: Slide | undefined, setSelected: (id: string) => void, setTitle: (value: string) => void, setBody: (value: string) => void): void {
 if (slide === undefined) return
 setSelected(slide.id)
 setTitle(slide.title)
 setBody(itemsText(slide))
}

/** 首次载入：工程正文与引擎状态互不阻塞，任一失败只提示一次。 */
function usePptLoad(deps: PptDeps, projectId: string, handlers: {
 setProject: Setter<WorkbenchProject>
 setSelected: Setter<string>
 setTitle: Setter<string>
 setBody: Setter<string>
 setEngine: Setter<EngineStatusView | null>
 setNotice: Setter<string>
 setLoading: Setter<boolean>
}): void {
 deps.React.useEffect(() => {
  if (projectId === '') {
   handlers.setLoading(false)
   handlers.setNotice('请先从作品库或对话计划选定一份演示文稿')
   return
  }
  let alive = true
  handlers.setLoading(true)
  void deps.client.load(projectId).then(next => {
   if (!alive) return
   handlers.setProject(next)
   fillDrafts(next, next.deck.slides[0], handlers.setSelected, handlers.setTitle, handlers.setBody)
   handlers.setNotice('')
  }).catch((error: unknown) => { if (alive) handlers.setNotice(describeError(error)) })
   .finally(() => { if (alive) handlers.setLoading(false) })
  void deps.client.engine().then(status => { if (alive) handlers.setEngine(status) }).catch(() => {
   if (alive) handlers.setEngine({ ok: false, root: null, packageVersion: null, capabilities: {}, reason: '引擎状态读取失败' })
  })
  return () => { alive = false }
 }, [projectId])
}

export function usePptProject(deps: PptDeps, projectId: string) {
 const [project, setProject] = deps.React.useState<WorkbenchProject | null>(null)
 const [engine, setEngine] = deps.React.useState<EngineStatusView | null>(null)
 const [selectedId, setSelectedId] = deps.React.useState<string>('')
 const [titleDraft, setTitleDraft] = deps.React.useState<string>('')
 const [bodyDraft, setBodyDraft] = deps.React.useState<string>('')
 const [notice, setNotice] = deps.React.useState<string>('')
 const [loading, setLoading] = deps.React.useState<boolean>(false)

 const fail = (error: unknown): void => setNotice(describeError(error))

 const reload = async (slideId?: string): Promise<void> => {
  const next = await deps.client.load(projectId)
  setProject(next)
  fillDrafts(next, next.deck.slides.find(item => item.id === (slideId ?? selectedId)) ?? next.deck.slides[0], setSelectedId, setTitleDraft, setBodyDraft)
 }

 usePptLoad(deps, projectId, { setProject, setSelected: setSelectedId, setTitle: setTitleDraft, setBody: setBodyDraft, setEngine, setNotice, setLoading })

 return { project, setProject, engine, loading, selectedId, setSelectedId, titleDraft, setTitleDraft, bodyDraft, setBodyDraft, notice, setNotice, fail, reload }
}

function slideFromDraft(current: Slide, body: string): Slide {
 const items = body.split('\n').map(text => text.trim()).filter(text => text !== '').map(text => ({ text }))
 return { ...current, items }
}

function replaceSlide(project: WorkbenchProject, slide: Slide, title: string): Deck {
 return { ...project.deck, slides: project.deck.slides.map(item => (item.id === slide.id ? { ...item, title, items: slide.items } : item)) }
}

function slideDirty(current: Slide, title: string, body: string): boolean {
 return title !== current.title || body !== itemsText(current)
}

export function usePptSave(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
 const { project, setProject, selectedId, titleDraft, bodyDraft, setNotice, fail } = state
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const savingRef = deps.React.useRef<boolean>(false)
 const current = slidesOf(project).find(item => item.id === selectedId) ?? slidesOf(project)[0]

 const save = async (): Promise<void> => {
  if (project === null || current === undefined) return
  if (!slideDirty(current, titleDraft, bodyDraft)) return
  // 自动保存与 Ctrl+S 可能重叠：后来的请求直接让位，避免同版本双写 409。
  if (savingRef.current) return
  savingRef.current = true
  const slide = slideFromDraft(current, bodyDraft)
  await runBusy(setBusy, fail, async () => {
   const result = await client.saveSlide({ id: project.meta.id, revision: project.meta.revision, slide, title: titleDraft })
   setProject({ meta: { ...project.meta, revision: result.revision }, deck: replaceSlide(project, slide, titleDraft) })
   setNotice(`已保存 · R${result.revision}`)
  })
  savingRef.current = false
 }

 deps.React.useEffect(() => {
  if (project === null || current === undefined) return undefined
  if (!slideDirty(current, titleDraft, bodyDraft)) return undefined
  const timer = setTimeout(() => void save(), AUTOSAVE_MS)
  return () => clearTimeout(timer)
 }, [titleDraft, bodyDraft, project?.meta.revision, selectedId])

 return { current, busy, save }
}

async function adoptFrame(client: PptClient, projectId: string, revision: number, frame: FrameCandidate, reload: (slideId: string) => Promise<void>, setNotice: Setter<string>, setFrames: (updater: (current: FrameCandidate[]) => FrameCandidate[]) => void): Promise<void> {
 const result = await client.adopt(projectId, frame.id, revision)
 await reload(frame.slideId)
 setNotice(`已采用 ${frame.layout} · R${result.revision}`)
 setFrames(current => current.filter(item => item.id !== frame.id))
}

export function usePptFrames(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
 const [frames, setFrames] = deps.React.useState<FrameCandidate[]>([])
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const { project, selectedId, setNotice, fail, reload } = state

 const makeFrames = async (): Promise<void> => {
  if (project === null || selectedId === '') return
  await runBusy(setBusy, fail, async () => {
   setFrames(await client.frames(project.meta.id, selectedId))
   setNotice('候选只临时保存 24 小时，采用后才写入工程')
  })
 }

 const adopt = async (frame: FrameCandidate): Promise<void> => {
  if (project === null) return
  await runBusy(setBusy, fail, () => adoptFrame(client, project.meta.id, project.meta.revision, frame, reload, setNotice, setFrames))
 }

 return { frames, busy, makeFrames, adopt }
}

export function usePptExport(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>, save: () => Promise<void>, Dialog: unknown) {
 const [exportView, setExportView] = deps.React.useState<ExportView | null>(null)
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const [dialogOpen, setDialogOpen] = deps.React.useState<boolean>(false)
 const { project, engine, setNotice, fail } = state

 // 点「导出」先开对话框；真正落盘在 confirmExport。
 const exportNow = (): void => {
  if (project === null) return
  if (engine !== null && !engine.ok) return setNotice(engine.reason ?? 'PPT 引擎未接通')
  setDialogOpen(true)
 }

 const confirmExport = async (dest: string): Promise<void> => {
  if (project === null) return
  setDialogOpen(false)
  await runBusy(setBusy, fail, async () => {
   await save()
   const result = await client.exportDeck(project.meta.id, dest)
   setExportView(result)
   setNotice(`已导出 ${result.files.length} 个文件`)
  })
 }

 const dialog = dialogOpen && project !== null && Dialog !== null
  ? deps.React.createElement(Dialog as never, {
    title: '导出演示文稿',
    items: exportItemsOf('ppt'),
    busy,
    pick: (defaultPath: string) => deps.sessions?.pickFolder(defaultPath) ?? Promise.resolve(null),
    onCancel: () => setDialogOpen(false),
    onConfirm: (dest: string) => void confirmExport(dest),
  })
  : null

 return { exportView, busy, exportNow, dialog }
}

export function usePptPreview(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
 const [previewUrl, setPreviewUrl] = deps.React.useState<string>('')
 const [, setBusy] = deps.React.useState<boolean>(false)
 const { project, setNotice, fail } = state

 deps.React.useEffect(() => (previewUrl === '' ? undefined : () => URL.revokeObjectURL(previewUrl)), [previewUrl])

 const previewNow = async (): Promise<void> => {
  if (project === null) return
  await runBusy(setBusy, fail, async () => {
   const html = await client.preview(project.meta.id)
   if (previewUrl !== '') URL.revokeObjectURL(previewUrl)
   setPreviewUrl(URL.createObjectURL(new Blob([html], { type: 'text/html' })))
   setNotice('预览来自最近一次导出，与当前版本一致')
  })
 }

 const closePreview = (): void => {
  if (previewUrl === '') return
  URL.revokeObjectURL(previewUrl)
  setPreviewUrl('')
 }

 return { previewUrl, previewNow, closePreview }
}

export function usePptUndo(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const { project, setNotice, fail, reload } = state

 const undoNow = async (): Promise<void> => {
  if (project === null) return
  await runBusy(setBusy, fail, async () => {
   await client.undo(project.meta.id, project.meta.revision)
   await reload()
   setNotice('已撤销上一步')
  })
 }

 return { busy, undoNow }
}

/** S3：样式库只读引擎能力；读失败就显示降级，不把空列表当"没有主题"。 */
export function usePptStyles(deps: PptDeps, client: PptClient, projectId: string) {
 const [catalog, setCatalog] = deps.React.useState<StyleCatalogView | null>(null)
 deps.React.useEffect(() => {
  if (projectId === '') return undefined
  let alive = true
  void client.styles().then(next => { if (alive) setCatalog(next) }).catch(() => {
   if (alive) setCatalog({ available: false, themes: [], blueprints: [], templates: [], reason: '样式目录读取失败' })
  })
  return () => { alive = false }
 }, [projectId])
 return catalog
}

/** 设计台：分组属性 + 即时写回 + 与选中页联动。 */
export function usePptDesign(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const [density, setDensity] = deps.React.useState<'airy' | 'balanced' | 'compact'>('balanced')
 const { project, selectedId, setNotice, fail, reload } = state
 const slide = slidesOf(project).find(item => item.id === selectedId)

 const applyTheme = async (themeId: string): Promise<void> => {
  if (project === null) return
  await runBusy(setBusy, fail, async () => {
   const result = await client.applyOps(project.meta.id, project.meta.revision, [{ type: 'set-theme', themeId, scope: 'deck' }])
   await reload()
   setNotice(`主题已切换 · R${result.revision}（内容未改）`)
  })
 }

 const applyLayout = async (layout: string): Promise<void> => {
  if (project === null || slide === undefined) return
  await runBusy(setBusy, fail, async () => {
   const result = await client.applyOps(project.meta.id, project.meta.revision, [{ type: 'set-layout', slideId: slide.id, layout }])
   await reload(slide.id)
   setNotice(`版式已改为 ${layout} · R${result.revision}`)
  })
 }

 return { busy, density, setDensity, slide, applyTheme, applyLayout }
}

/** S5：异步导出——排队、轮询、可取消；不再让按钮转圈等引擎。 */
export function usePptJob(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>, Dialog: unknown) {
 const [job, setJob] = deps.React.useState<ExportJobView | null>(null)
 const [dialogOpen, setDialogOpen] = deps.React.useState<boolean>(false)
 const { project, setNotice, fail } = state

 // 「后台导出」同样先选地点，确认才入队。
 const start = (): void => {
  if (project === null) return
  setDialogOpen(true)
 }

 const confirmQueue = async (dest: string): Promise<void> => {
  if (project === null) return
  setDialogOpen(false)
  try {
   const queued = await client.enqueueExport(project.meta.id, dest)
   setJob(queued)
   setNotice(`已进入导出队列（${queued.state}）`)
  } catch (error) {
   fail(error)
  }
 }

 deps.React.useEffect(() => {
  if (job === null || job.state === 'done' || job.state === 'failed' || job.state === 'canceled') return undefined
  const timer = setTimeout(() => {
   void client.exportJob(job.projectId, job.id).then(next => setJob(next)).catch(error => fail(error))
  }, 1200)
  return () => clearTimeout(timer)
 }, [job])

 const cancel = async (): Promise<void> => {
  if (job === null) return
  await client.cancelJob(job.projectId, job.id).catch(error => fail(error))
 }

 const dialog = dialogOpen && project !== null && Dialog !== null
  ? deps.React.createElement(Dialog as never, {
    title: '后台导出演示文稿',
    items: exportItemsOf('ppt'),
    busy: job !== null && (job.state === 'queued' || job.state === 'running'),
    pick: (defaultPath: string) => deps.sessions?.pickFolder(defaultPath) ?? Promise.resolve(null),
    onCancel: () => setDialogOpen(false),
    onConfirm: (dest: string) => void confirmQueue(dest),
  })
  : null

 return { job, start, cancel, dialog }
}

/**
 * 创建 PPT 工位组件。
 *
 * @param deps - React、翻译、状态仓与 HTTP 客户端。
 */
export function createPptWorkbench(deps: PptDeps): unknown {
 const client = deps.client
 const ExportDialog = createExportDialog(deps)
 return function PptWorkbench(): unknown {
  const projectId = deps.store.get().selectedProject ?? ''
  const state = usePptProject(deps, projectId)
  const editor = usePptSave(deps, client, state)
  const frames = usePptFrames(deps, client, state)
  const actions = usePptExport(deps, client, state, editor.save, ExportDialog)
  const preview = usePptPreview(deps, client, state)
  const undo = usePptUndo(deps, client, state)
  const styles = usePptStyles(deps, client, projectId)
  const design = usePptDesign(deps, client, state)
  const job = usePptJob(deps, client, state, ExportDialog)
  const [chatOpen, setChatOpen] = deps.React.useState<boolean>(false)
  const workspace = useStationWorkspace(deps)
  const inlineRef = deps.React.useRef<unknown>(null)

  if (projectId === '') {
   return deps.React.createElement('div', { className: 'dsd-ppt dsd-ppt-empty' }, deps.React.createElement('p', null, state.notice))
  }

  const parts: PptParts = { state, editor, frames, actions, preview, undo, styles, design, job }
  const Inline = ensureInlineChat(deps, inlineRef)

  return deps.React.createElement('div', { className: 'dsd-ppt', 'data-busy': String(editor.busy), 'data-chat': String(chatOpen) },
   pptBar(barInputOf(deps, parts, chatOpen, setChatOpen, workspace.open, workspace.toggle)),
   workspace.panel,
   pptGrid(gridInputOf(deps, parts)),
   chatBlock(deps, Inline, chatOpen, workspace.session, workspace.setChatBusy),
   actions.dialog,
   job.dialog,
   previewDrawer(deps, preview.previewUrl, preview.closePreview),
  )
 }
}
