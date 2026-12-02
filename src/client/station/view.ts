/**
 * 三工位页：结构/卡片/文字共用一套壳与保存语义。
 *
 * 页面与卡片自动保存 600ms；文字工位默认不建工程，只有点「存为作品」才落盘。
 */

import type { CardSet, StationPayload, TextDoc, WebProject } from '../../shared/contract.js'
import { emptyPayload } from '../../shared/station-payload.js'
import type { PanelStore } from '../store.js'
import type { ReactApi, Setter, Translate } from '../types.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'
import type { StationClient, StationSnapshot } from './client.js'

export interface StationDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: StationClient
 kind: 'page' | 'card' | 'text'
}

const AUTOSAVE_MS = 600

/** 段落级 diff：相同 keep、改写 replace、仅原文 delete、仅新文 add。 */
function diffText(source: string, rewritten: string): TextDoc['segments'] {
 const left = source.split(/\n+/).map(value => value.trim()).filter(Boolean)
 const right = rewritten.split(/\n+/).map(value => value.trim()).filter(Boolean)
 const segments: TextDoc['segments'] = []
 for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
  const before = left[index] ?? ''
  const after = right[index] ?? ''
  const kind = before === after ? 'keep' : before === '' ? 'add' : after === '' ? 'delete' : 'replace'
  segments.push({ id: `seg-${index + 1}`, kind, before, after })
 }
 return segments
}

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

 useStationLoad(deps, projectId, { setProject, setPayload, setSelected, lastSavedRef, setNotice })

 return { project, setProject, payload, setPayload, selected, setSelected, notice, setNotice, fail, lastSavedRef }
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

/** 导出：先保存再导出，降级项一并提示。 */
function useStationExport(deps: StationDeps, projectId: string, state: ReturnType<typeof useStationProject>, save: () => Promise<void>) {
 const [busy, setBusy] = deps.React.useState<boolean>(false)
 const runExport = async (): Promise<void> => {
  if (projectId === '') return
  await runBusy(setBusy, state.fail, async () => {
   await save()
   const result = await deps.client.exportStation(projectId)
   state.setNotice(`已导出 ${result.files.length} 个文件 · ${result.degraded.join(' / ')}`)
  })
 }
 return { exportBusy: busy, runExport }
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

function outlineTitle(web: WebProject, pageId: string, fallback = '未命名'): string {
 return web.outline.find(item => item.pageId === pageId)?.title ?? fallback
}

function withPageTitle(web: WebProject, pageId: string, title: string): WebProject {
 return { ...web, outline: web.outline.map(item => (item.pageId === pageId ? { ...item, title } : item)) }
}

function withPageHtml(web: WebProject, pageId: string, html: string): WebProject {
 return { ...web, pages: web.pages.map(item => (item.id === pageId ? { ...item, html, status: html === '' ? 'empty' : 'draft' } : item)) }
}

function appendPage(web: WebProject): WebProject {
 const id = `p${web.pages.length + 1}`
 return { ...web, pages: [...web.pages, { id, html: '', status: 'empty', revision: 1 }], outline: [...web.outline, { pageId: id, title: '新页面', path: `${id}.html`, sections: [] }] }
}

function renderPageEditor(React: ReactApi, web: WebProject, pageId: string, onChange: (next: WebProject) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 const valueOf = (event: Record<string, unknown>): string => String((event.target as { value?: string } | undefined)?.value ?? '')
 const page = web.pages.find(item => item.id === pageId)
 if (page === undefined) return el('p', { className: 'dsd-station-empty' }, '还没有页面')
 return el('div', { className: 'dsd-station-editor' },
  el('input', { className: 'dsd-station-title', value: outlineTitle(web, pageId, ''), 'aria-label': '页面标题',
   onChange: (event: Record<string, unknown>) => onChange(withPageTitle(web, pageId, valueOf(event))) }),
  el('textarea', { className: 'dsd-station-code', value: page.html, rows: 16, 'aria-label': '页面 HTML', placeholder: '<!doctype html>…',
   onChange: (event: Record<string, unknown>) => onChange(withPageHtml(web, pageId, valueOf(event))) }),
 )
}

function renderPageView(React: ReactApi, web: WebProject, selected: string, onSelect: Setter<string>, onChange: (next: WebProject) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 const active = web.pages.find(page => page.id === selected) ?? web.pages[0]
 const addPage = (): void => {
  const next = appendPage(web)
  onChange(next)
  onSelect(next.pages[next.pages.length - 1]?.id ?? '')
 }
 return el('div', { className: 'dsd-station-split' },
  el('div', { className: 'dsd-station-list' },
   ...web.pages.map(page => el('button', { type: 'button', key: page.id, className: `dsd-station-item${page.id === selected ? ' is-active' : ''}`, onClick: () => onSelect(page.id) },
    page.id, ' · ', outlineTitle(web, page.id))),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: addPage }, '加一页'),
  ),
  renderPageEditor(React, web, active?.id ?? '', onChange),
 )
}

function updateCard(cards: CardSet, id: string, patch: Partial<CardSet['cards'][number]>, onChange: (next: CardSet) => void): void {
 onChange({ ...cards, cards: cards.cards.map(item => (item.id === id ? { ...item, ...patch } : item)) })
}

function cardRow(React: ReactApi, card: CardSet['cards'][number], onUpdate: (patch: Partial<CardSet['cards'][number]>) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 const valueOf = (event: Record<string, unknown>): string => String((event.target as { value?: string } | undefined)?.value ?? '')
 return el('div', { className: 'dsd-station-card', key: card.id },
  el('input', { className: 'dsd-station-title', value: card.title, 'aria-label': '卡片标题', onChange: (event: Record<string, unknown>) => onUpdate({ title: valueOf(event) }) }),
  el('textarea', { className: 'dsd-station-body', value: card.body, rows: 3, maxLength: 120, 'aria-label': '卡片正文', onChange: (event: Record<string, unknown>) => onUpdate({ body: valueOf(event) }) }),
 )
}

function renderCardView(React: ReactApi, cards: CardSet, onChange: (next: CardSet) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 const valueOf = (event: Record<string, unknown>): string => String((event.target as { value?: string } | undefined)?.value ?? '')
 return el('div', { className: 'dsd-station-editor' },
  el('div', { className: 'dsd-station-row' },
   el('span', null, '画幅'),
   el('select', { className: 'dsd-station-select', value: cards.aspect,
    onChange: (event: Record<string, unknown>) => onChange({ ...cards, aspect: valueOf(event) as CardSet['aspect'] }) },
   el('option', { value: '3:4' }, '3:4 · 小红书'), el('option', { value: '1:1' }, '1:1 · 分享卡'), el('option', { value: '21:9' }, '21:9 · 公众号头图')),
   el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChange({ ...cards, cards: [...cards.cards, { id: `c${cards.cards.length + 1}`, title: '新卡片', body: '', status: 'draft' }] }) }, '加一张'),
  ),
  ...cards.cards.map(card => cardRow(React, card, patch => updateCard(cards, card.id, patch, onChange))),
 )
}

function segmentRow(React: ReactApi, segment: TextDoc['segments'][number]): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 return el('p', { className: `dsd-seg is-${segment.kind}`, key: segment.id },
  segment.kind === 'add' ? '' : segment.before,
  segment.kind === 'replace' ? el('span', { className: 'dsd-seg-arrow' }, ' → ') : null,
  segment.kind === 'keep' ? '' : segment.after)
}

function renderTextDiff(React: ReactApi, segments: TextDoc['segments']): unknown {
 if (segments.length === 0) return null
 return React.createElement('div', { className: 'dsd-station-diff' }, ...segments.map(segment => segmentRow(React, segment)))
}

function renderTextView(React: ReactApi, text: TextDoc, onChange: (next: TextDoc) => void): unknown {
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => React.createElement(tag, props ?? null, ...children)
 const valueOf = (event: Record<string, unknown>): string => String((event.target as { value?: string } | undefined)?.value ?? '')
 return el('div', { className: 'dsd-station-text' },
  el('textarea', { className: 'dsd-station-body', value: text.source, rows: 12, 'aria-label': '原文',
   onChange: (event: Record<string, unknown>) => onChange({ ...text, source: valueOf(event) }) }),
  el('textarea', { className: 'dsd-station-body', value: text.rewritten, rows: 12, 'aria-label': '改写',
   onChange: (event: Record<string, unknown>) => {
    const value = valueOf(event)
    onChange({ ...text, rewritten: value, segments: diffText(text.source, value) })
   } }),
  el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => onChange({ ...text, segments: diffText(text.source, text.rewritten) }) }, '重新对比'),
  renderTextDiff(React, text.segments),
  el('p', { className: 'dsd-station-hint' }, `原文 ${text.source.length} / 20000 字 · 段落级 diff`),
 )
}

/**
 * 创建三工位组件。
 *
 * @param deps - React、状态仓、HTTP 客户端与工位类型。
 */
function stationTitle(kind: StationDeps['kind']): string {
 if (kind === 'page') return '网页'
 return kind === 'card' ? '图文卡片' : '文字'
}

function stationBody(deps: StationDeps, state: ReturnType<typeof useStationProject>): unknown {
 if (state.payload.kind === 'page') return renderPageView(deps.React, state.payload.web, state.selected, state.setSelected, web => state.setPayload({ kind: 'page', web }))
 if (state.payload.kind === 'card') return renderCardView(deps.React, state.payload.cards, cards => state.setPayload({ kind: 'card', cards }))
 return renderTextView(deps.React, state.payload.text, text => state.setPayload({ kind: 'text', text }))
}

function saveAsWorkButton(deps: StationDeps, busy: boolean, onSave: () => void, el: (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown): unknown {
 if (deps.kind !== 'text') return null
 return el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: busy, onClick: onSave }, '存为作品')
}

function stationHint(kind: StationDeps['kind']): string {
 if (kind === 'text') return '默认不建工程；只有「存为作品」才写入作品库。'
 return '自动保存 600ms；导出前会跑断链/alt 检查。'
}

function stationBar(context: {
 deps: StationDeps
 state: ReturnType<typeof useStationProject>
 busy: boolean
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
}): unknown {
 const { deps, state, saver, check, exporter, work } = context
 const el = (tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown => deps.React.createElement(tag, props ?? null, ...children)
 const busy = saver.busy || check.checkBusy || exporter.exportBusy
 return el('div', { className: 'dsd-station', 'data-kind': deps.kind },
  stationBar({ deps, state, busy, onCheck: () => void check.runCheck(), onExport: () => void exporter.runExport(), onSave: () => void work.saveAsWork(), el }),
  stationBody(deps, state),
  el('p', { className: 'dsd-station-hint' }, stationHint(deps.kind)),
 )
}

/**
 * 创建三工位组件（网页/卡片/文字共用一套壳）。
 *
 * @param deps - React、状态仓、HTTP 客户端与工位类型。
 */
export function createStationWorkbench(deps: StationDeps): unknown {
 return function StationWorkbench(): unknown {
  const projectId = deps.store.get().selectedProject ?? ''
  const state = useStationProject(deps, projectId)
  const saver = useStationSave(deps, projectId, state)
  useStationAutosave(deps, state, saver.save)
  const check = useStationCheck(deps, projectId, state)
  const exporter = useStationExport(deps, projectId, state, saver.save)
  const work = useSaveAsWork(deps, state, saver.busy, saver.setBusy)
  return renderStation({ deps, state, saver, check, exporter, work })
 }
}
