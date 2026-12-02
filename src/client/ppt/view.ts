/**
 * PPT 工位页：左侧页轨、中间单页精修、右侧候选与导出。
 *
 * 状态只走 `PptClient`（DTO/HTTP）；组件本身不拼路径、不读文件系统。
 * 自动保存 600ms 防抖，Ctrl/Cmd+S 立即提交；Esc 先退出输入，再关预览。
 */

import type { Deck, EngineStatusView, ExportView, FrameCandidate, Slide, WorkbenchProject } from '../../shared/contract.js'
import type { PanelStore } from '../store.js'
import type { ReactApi, Setter, Translate } from '../types.js'
import type { PptClient } from './client.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'

export interface PptDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: PptClient
}

const AUTOSAVE_MS = 600

function formatBytes(bytes: number): string {
 if (bytes < 1024) return `${bytes} B`
 if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
 return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function itemsText(slide: Slide): string {
 return (slide.items ?? []).map(item => item.text ?? '').join('\n')
}

function slidesOf(project: WorkbenchProject | null): Slide[] {
 return project?.deck.slides ?? []
}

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
}): void {
 deps.React.useEffect(() => {
  if (projectId === '') {
   handlers.setNotice('请先从作品库或对话计划选定一份演示文稿')
   return
  }
  let alive = true
  void deps.client.load(projectId).then(next => {
   if (!alive) return
   handlers.setProject(next)
   fillDrafts(next, next.deck.slides[0], handlers.setSelected, handlers.setTitle, handlers.setBody)
   handlers.setNotice('')
  }).catch((error: unknown) => { if (alive) handlers.setNotice(describeError(error)) })
  void deps.client.engine().then(status => { if (alive) handlers.setEngine(status) }).catch(() => {
   if (alive) handlers.setEngine({ ok: false, root: null, packageVersion: null, capabilities: {}, reason: '引擎状态读取失败' })
  })
  return () => { alive = false }
 }, [projectId])
}

function usePptProject(deps: PptDeps, projectId: string) {
 const [project, setProject] = deps.React.useState<WorkbenchProject | null>(null)
 const [engine, setEngine] = deps.React.useState<EngineStatusView | null>(null)
 const [selectedId, setSelectedId] = deps.React.useState<string>('')
 const [titleDraft, setTitleDraft] = deps.React.useState<string>('')
 const [bodyDraft, setBodyDraft] = deps.React.useState<string>('')
 const [notice, setNotice] = deps.React.useState<string>('')

 const fail = (error: unknown): void => setNotice(describeError(error))

 const reload = async (slideId?: string): Promise<void> => {
  const next = await deps.client.load(projectId)
  setProject(next)
  fillDrafts(next, next.deck.slides.find(item => item.id === (slideId ?? selectedId)) ?? next.deck.slides[0], setSelectedId, setTitleDraft, setBodyDraft)
 }

 usePptLoad(deps, projectId, { setProject, setSelected: setSelectedId, setTitle: setTitleDraft, setBody: setBodyDraft, setEngine, setNotice })

 return { project, setProject, engine, selectedId, setSelectedId, titleDraft, setTitleDraft, bodyDraft, setBodyDraft, notice, setNotice, fail, reload }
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

function usePptSave(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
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

function usePptFrames(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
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

function usePptExport(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>, save: () => Promise<void>) {
 const [exportView, setExportView] = deps.React.useState<ExportView | null>(null)
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const { project, engine, setNotice, fail } = state

 const exportNow = async (): Promise<void> => {
  if (project === null) return
  if (engine !== null && !engine.ok) return setNotice(engine.reason ?? 'PPT 引擎未接通')
  await runBusy(setBusy, fail, async () => {
   await save()
   const result = await client.exportDeck(project.meta.id)
   setExportView(result)
   setNotice(`已导出 ${result.files.length} 个文件`)
  })
 }

 return { exportView, busy, exportNow }
}

function usePptPreview(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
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

function usePptUndo(deps: PptDeps, client: PptClient, state: ReturnType<typeof usePptProject>) {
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
function pptRail(React: ReactApi, slides: Slide[], selectedId: string, onSelect: (slide: Slide) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 return el('aside', { className: 'dsd-ppt-rail', 'aria-label': '页面' },
  el('p', { className: 'dsd-ppt-rail-title' }, `共 ${slides.length} 页`),
  ...slides.map((slide, index) => el('button', {
   type: 'button', key: slide.id,
   className: `dsd-ppt-thumb${slide.id === selectedId ? ' is-active' : ''}`,
   'aria-pressed': slide.id === selectedId,
   onClick: () => onSelect(slide),
  },
  el('span', { className: 'dsd-ppt-thumb-no' }, String(index + 1).padStart(2, '0')),
  el('span', { className: 'dsd-ppt-thumb-title' }, slide.title || '未命名页'),
  el('span', { className: 'dsd-ppt-thumb-layout' }, slide.layout)),
  ),
 )
}

function pptCanvas(React: ReactApi, title: string, body: string, aspect: string, ref: { current: HTMLElement | null }, onTitle: (value: string) => void, onBody: (value: string) => void, onKeyDown: (event: Record<string, unknown>) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 return el('div', { className: 'dsd-ppt-canvas', ref, tabIndex: 0, onKeyDown },
  el('div', { className: 'dsd-ppt-canvas-inner', 'data-aspect': aspect },
   el('input', { className: 'dsd-ppt-title', value: title, 'aria-label': '页标题', onChange: (event: Record<string, unknown>) => onTitle(String((event.target as { value?: string } | undefined)?.value ?? '')) }),
   el('textarea', { className: 'dsd-ppt-body', value: body, rows: 8, 'aria-label': '页内要点，每行一条', placeholder: '每行一条要点', onChange: (event: Record<string, unknown>) => onBody(String((event.target as { value?: string } | undefined)?.value ?? '')) }),
   el('p', { className: 'dsd-ppt-hint' }, '600ms 自动保存 · ⌘/Ctrl+S 立即保存 · Esc 退出编辑'),
  ),
 )
}

function pptSide(React: ReactApi, props: {
 frames: FrameCandidate[]; exportView: ExportView | null; busy: boolean; engineOk: boolean
 onFrames: () => void; onAdopt: (frame: FrameCandidate) => void; onExport: () => void; onPreview: () => void
}): unknown {
 const el = (tag: string, props2?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props2 ?? null, ...children)
 return el('aside', { className: 'dsd-ppt-side', 'aria-label': '候选与导出' },
  el('div', { className: 'dsd-ppt-side-block' },
   el('h3', null, '候选画框'),
   el('button', { type: 'button', className: 'dsd-btn', disabled: props.busy, onClick: props.onFrames }, '出 3 个候选'),
   props.frames.length === 0 ? el('p', { className: 'dsd-ppt-meta' }, '候选只影响版式，不动文案') : null,
   ...props.frames.map(frame => el('div', { className: 'dsd-ppt-frame', key: frame.id },
    el('span', { className: 'dsd-ppt-frame-name' }, `${frame.layout} · ${frame.density}`),
    el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: props.busy, onClick: () => props.onAdopt(frame) }, '采用'),
   )),
  ),
  el('div', { className: 'dsd-ppt-side-block' },
   el('h3', null, '导出'),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: props.busy || !props.engineOk, onClick: props.onExport }, props.busy ? '处理中…' : '导出 HTML / PPTX'),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: props.onPreview }, '沙箱预览'),
   props.exportView === null ? null : el('ul', { className: 'dsd-ppt-files' },
    ...props.exportView.files.map(file => el('li', { key: file.path }, el('span', null, file.name), el('span', { className: 'dsd-ppt-meta' }, formatBytes(file.bytes))),
   )),
  ),
 )
}

/**
 * 创建 PPT 工位组件。
 *
 * @param deps - React、翻译、状态仓与 HTTP 客户端。
 */
function selectPptSlide(editor: { save: () => Promise<void> }, setters: { select: Setter<string>; title: Setter<string>; body: Setter<string> }, slide: Slide): void {
 void editor.save()
 setters.select(slide.id)
 setters.title(slide.title)
 setters.body(itemsText(slide))
}

function handlePptKey(event: Record<string, unknown>, save: () => Promise<void>, closePreview: () => void): void {
 const key = String(event.key ?? '')
 if ((event.ctrlKey === true || event.metaKey === true) && key.toLowerCase() === 's') {
  (event as { preventDefault?: () => void }).preventDefault?.()
  void save()
  return
 }
 if (key === 'Escape') closePreview()
}

function pptBadge(React: ReactApi, engine: EngineStatusView | null): unknown {
 if (engine === null) return React.createElement('span', { className: 'dsd-ppt-meta' }, '引擎探测中…')
 return React.createElement('span', { className: `dsd-ppt-meta${engine.ok ? '' : ' is-warn'}`, 'data-engine': String(engine.ok) }, engine.ok ? `引擎 ${engine.packageVersion ?? '已就绪'}` : '引擎未接通')
}

function anyBusy(values: boolean[]): boolean {
 return values.some(Boolean)
}

function pptBar(context: {
 React: ReactApi
 state: ReturnType<typeof usePptProject>
 onUndo: () => void
}): unknown {
 const { React, state, onUndo } = context
 return React.createElement('div', { className: 'dsd-ppt-bar' },
  React.createElement('span', { className: 'dsd-ppt-rev' }, `R${state.project?.meta.revision ?? 0}`),
  pptBadge(React, state.engine),
  state.notice === '' ? null : React.createElement('span', { className: 'dsd-ppt-notice', role: 'status' }, state.notice),
  React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: onUndo }, '撤销'),
 )
}

function pptGrid(context: {
 deps: PptDeps
 state: ReturnType<typeof usePptProject>
 editor: ReturnType<typeof usePptSave>
 frames: ReturnType<typeof usePptFrames>
 actions: ReturnType<typeof usePptExport>
 preview: ReturnType<typeof usePptPreview>
 undo: ReturnType<typeof usePptUndo>
}): unknown {
 const { deps, state, editor, frames, actions, preview, undo } = context
 const frameRef = deps.React.useRef<HTMLElement | null>(null)
 const setters = { select: state.setSelectedId, title: state.setTitleDraft, body: state.setBodyDraft }
 const onKeyDown = (event: Record<string, unknown>): void => handlePptKey(event, editor.save, preview.closePreview)
 const busy = anyBusy([editor.busy, frames.busy, actions.busy, undo.busy])
 return deps.React.createElement('div', { className: 'dsd-ppt-grid' },
  pptRail(deps.React, slidesOf(state.project), state.selectedId, slide => selectPptSlide(editor, setters, slide)),
  pptCanvas(deps.React, state.titleDraft, state.bodyDraft, state.project?.deck.aspect ?? '16:9', frameRef, state.setTitleDraft, state.setBodyDraft, onKeyDown),
  pptSide(deps.React, { frames: frames.frames, exportView: actions.exportView, busy, engineOk: state.engine?.ok ?? false, onFrames: () => void frames.makeFrames(), onAdopt: frame => void frames.adopt(frame), onExport: () => void actions.exportNow(), onPreview: () => void preview.previewNow() }),
 )
}

/**
 * 创建 PPT 工位组件。
 *
 * @param deps - React、翻译、状态仓与 HTTP 客户端。
 */
export function createPptWorkbench(deps: PptDeps): unknown {
 const client = deps.client
 return function PptWorkbench(): unknown {
  const projectId = deps.store.get().selectedProject ?? ''
  const state = usePptProject(deps, projectId)
  const editor = usePptSave(deps, client, state)
  const frames = usePptFrames(deps, client, state)
  const actions = usePptExport(deps, client, state, editor.save)
  const preview = usePptPreview(deps, client, state)
  const undo = usePptUndo(deps, client, state)
  const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => deps.React.createElement(tag, props ?? null, ...children)

  if (projectId === '') return el('div', { className: 'dsd-ppt dsd-ppt-empty' }, el('p', null, state.notice))

  const bar = pptBar({ React: deps.React, state, onUndo: () => void undo.undoNow() })
  const grid = pptGrid({ deps, state, editor, frames, actions, preview, undo })
  return el('div', { className: 'dsd-ppt', 'data-busy': String(editor.busy) }, bar, grid,
   preview.previewUrl === '' ? null : el('div', { className: 'dsd-ppt-preview' }, el('iframe', { title: '导出预览', src: preview.previewUrl, sandbox: 'allow-scripts' })),
  )
 }
}