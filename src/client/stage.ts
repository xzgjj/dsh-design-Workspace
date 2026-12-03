/**
 * 工位页（演示文稿 / 网页 / 图文卡片 / 文字）。
 *
 * 开始页结构固定为：标题 → 对话框 → 新建 / 打开 → 示例与最近作品。
 * 三个工位共用同一个 `NewProjectDialog`（同一壳、字段按 kind 切换），
 * 打开走作品库抽屉（复用 `/projects` 列表），不另写页面。
 */

import { findPage, type PageId } from './nav.js'
import { emptyPayload } from '../shared/station-payload.js'
import { createPptWorkbench } from './ppt/view.js'
import { createCanvasWorkbench } from './canvas/view.js'
import type { PptClient } from './ppt/client.js'
import { createStationWorkbench } from './station/view.js'
import type { StationClient } from './station/client.js'
import { readPrefs } from './design-prefs.js'
import { createNewProjectDialog, type NewProjectRequest } from './new-project.js'
import { createWorksDrawer } from './works-drawer.js'
import { screenState } from './states.js'
import type { PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'

export interface StageDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 ppt: PptClient
 station: StationClient
 openPreview?: (request: { projectId: string; page?: string; title?: string }) => boolean
}

function el(deps: StageDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

const STATION_TITLE: Record<string, string> = { ppt: '演示文稿', page: '网页', card: '图文卡片', text: '文字工坊' }

/**
 * 把工位里的草稿交给对话页。
 *
 * 对话 composer 由 vendor 工作台自己持有，外部无法往里写值；
 * 因此这里只做"复制 + 切页"：用户到对话页直接粘贴即可发送。
 *
 * 剪贴板在非安全上下文或无权限时会拒绝，这时静默跳过——切页本身仍发生，
 * 用户可以手输；不在这里弹错，避免把"环境限制"说成"功能坏了"。
 */
function handoffDraft(deps: StageDeps, text: string): void {
 const clipboard = (globalThis.navigator as { clipboard?: { writeText(value: string): Promise<void> } } | undefined)?.clipboard
 void clipboard?.writeText(text).catch(() => {})
 deps.store.setPage('home')
}

/** 工位内的发送入口：草稿为空时不动（不切页、不复制空串）。 */
function handoff(deps: StageDeps, draft: string): void {
 const text = draft.trim()
 if (text === '') return
 handoffDraft(deps, text)
}

const EXAMPLES: Record<string, string[]> = {
 ppt: ['把上周的评审结论整理成 8 页复盘', '给新品做一份 12 页发布方案', '把这份季报拆成高管汇报版'],
 page: ['做一页新品落地页，瑞士网格风格', '把这段介绍做成可截图的长图', '给活动做一页报名页'],
 card: ['把这篇长文拆成 6 张卡片', '给课程做一组知识点卡片', '把数据结论做成 3 张对比卡'],
 text: ['把这段口语稿改成书面表达', '把这段话压到 300 字以内', '把公告改成更亲和的语气'],
}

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

/** 建工程：PPT 走 deck 创建，其余三工位走载荷创建。 */
async function createFrom(deps: StageDeps, request: NewProjectRequest): Promise<string> {
 if (request.kind === 'ppt') {
  if (request.source !== 'blueprint' && request.file !== null) {
   const imported = await deps.ppt.importPptx(request.file, request.title)
   return imported.meta.id
  }
  const project = await deps.ppt.create(request.title)
  const slide = project.deck.slides[0]
  if (slide !== undefined && request.outline.length > 0) {
   const [head, ...rest] = request.outline
   const next = { ...slide, title: head ?? request.title, items: rest.map(text => ({ text })) }
   await deps.ppt.saveSlide({ id: project.meta.id, revision: project.meta.revision, slide: next, title: head ?? request.title })
  }
  return project.meta.id
 }
 const payload = payloadOf(request) as Parameters<StationClient['create']>[2]
 const created = await deps.station.create(request.kind as 'page' | 'card' | 'text', request.title, payload)
 return created.meta.id
}

/** 开始页：标题 → 对话框 → 新建/打开 → 示例与最近作品。 */
function renderStart(deps: StageDeps, page: PageId): unknown {
 const [busy, setBusy] = deps.React.useState(false)
 const [error, setError] = deps.React.useState('')
 const [draft, setDraft] = deps.React.useState('')
 const send = (): void => {
  handoff(deps, draft)
  setDraft('')
 }
 const snapshot = deps.store.get()
 const prefs = readPrefs()
 const title = STATION_TITLE[page] ?? '未命名作品'
 const kind = page === 'text' || page === 'card' || page === 'page' ? page : 'ppt'
 const recent = snapshot.works.filter(work => work.kind === kind).slice(0, 4)
 const recentState = screenState({ loading: snapshot.worksLoading, hasData: recent.length > 0, error: null })

 const openDialog = (): void => deps.store.setNewOpen(true)
 const onCreate = (request: NewProjectRequest): void => {
  setBusy(true)
  setError('')
  void createFrom(deps, request)
   .then(id => {
    deps.store.setSelectedProject(id)
    void deps.store.loadWorks()
    deps.store.setNewOpen(false)
   })
   .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
   .finally(() => setBusy(false))
 }

 const Dialog = createNewProjectDialog({ React: deps.React, t: deps.t, kind, prefs, onCreate, onClose: () => deps.store.setNewOpen(false) })
 const Drawer = createWorksDrawer({ React: deps.React, t: deps.t, store: deps.store })

 return el(deps, 'div', { className: 'dsd-page dsd-page-start' },
  el(deps, 'header', { className: 'dsd-start-head' },
   el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t(findPage(page).labelKey)),
   el(deps, 'p', { className: 'dsd-start-lede' }, deps.t(`start.lede.${kind}`)),
  ),
  el(deps, 'div', { className: 'dsd-start-composer' },
   el(deps, 'textarea', {
    className: 'dsd-composer-input',
    rows: 3,
    value: draft,
    placeholder: deps.t('start.placeholder'),
    'aria-label': deps.t('start.placeholder'),
    onChange: (event: Record<string, unknown>) => setDraft(String((event.target as { value?: string } | undefined)?.value ?? '')),
    onKeyDown: (event: Record<string, unknown>) => {
     if (event.key === 'Enter' && event.shiftKey !== true) {
      (event as { preventDefault?: () => void }).preventDefault?.()
      send()
     }
    },
   }),
   el(deps, 'div', { className: 'dsd-composer-actions' },
    el(deps, 'span', { className: 'dsd-composer-hint' }, deps.t('start.composer.hint')),
    el(deps, 'button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: send, disabled: draft.trim() === '' }, deps.t('start.send')),
   ),
  ),
  el(deps, 'div', { className: 'dsd-start-actions' },
   el(deps, 'button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: openDialog, disabled: busy }, busy ? deps.t('start.creating') : deps.t('start.new')),
   el(deps, 'button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: () => deps.store.setWorksOpen(true) }, deps.t('start.open')),
  ),
  error === '' ? null : el(deps, 'p', { className: 'dsd-error', role: 'alert' }, error),
  el(deps, 'section', { className: 'dsd-start-examples' },
   el(deps, 'h2', null, deps.t('start.examples.title')),
   el(deps, 'div', { className: 'dsd-chips' },
    ...(EXAMPLES[kind] ?? []).map((example, index) => el(deps, 'button', {
     key: `example-${index}`,
     type: 'button',
     className: 'dsd-chip-btn',
     onClick: () => { setDraft(example); handoffDraft(deps, example) },
    }, example)),
   ),
  ),
  el(deps, 'section', { className: 'dsd-start-recent' },
   el(deps, 'h2', null, deps.t('start.recent.title')),
   recentState === 'loading'
    ? el(deps, 'p', { className: 'dsd-muted' }, deps.t('state.loading.title'))
    : recentState === 'empty'
     ? el(deps, 'p', { className: 'dsd-muted' }, deps.t('start.recent.empty'))
     : el(deps, 'div', { className: 'dsd-recent-grid' },
         ...recent.map(work => el(deps, 'button', {
          key: work.id,
          type: 'button',
          className: 'dsd-recent-card',
          onClick: () => { deps.store.setSelectedProject(work.id); deps.store.setPage(page) },
         },
         el(deps, 'span', { className: 'dsd-recent-kind' }, deps.t(`kind.${work.kind}`)),
         el(deps, 'span', { className: 'dsd-recent-title' }, work.title),
         el(deps, 'time', { className: 'dsd-recent-time' }, new Date(work.updatedAt).toLocaleDateString()),
         )),
       ),
  ),
  snapshot.newOpen ? deps.React.createElement(Dialog, null) : null,
  deps.React.createElement(Drawer, null),
 )
}

/**
 * 创建工位页组件。
 *
 * @param deps - React、翻译、状态仓与 HTTP 客户端。
 */
export function createStage(deps: StageDeps): unknown {
 const Ppt = createPptWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.ppt })
 const Page = createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, kind: 'page', ...(deps.openPreview === undefined ? {} : { openPreview: deps.openPreview }) })
 const Card = createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, kind: 'card' })
 const Text = createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, kind: 'text' })
 const Canvas = createCanvasWorkbench({ React: deps.React, t: deps.t, store: deps.store })
 return function Stage(): unknown {
  const snapshot = deps.store.get()
  const page = findPage(snapshot.page)
  if (page.group !== 'station') return null
  if (page.id === 'canvas') return deps.React.createElement(Canvas, null)
  if (page.id === 'ppt' && snapshot.selectedProject !== null) return deps.React.createElement(Ppt, null)
  if (page.id === 'page' && snapshot.selectedProject !== null) return deps.React.createElement(Page, null)
  if (page.id === 'card' && snapshot.selectedProject !== null) return deps.React.createElement(Card, null)
  if (page.id === 'text') return deps.React.createElement(Text, null)
  const tab = snapshot.tab[page.id]
  if (snapshot.selectedProject === null && (tab === undefined || tab === 'start')) return renderStart(deps, page.id)
  const tabDef = page.tabs.find(item => item.id === tab) ?? page.tabs[0]
  const head = el(
   deps,
   'div',
   { className: 'dsd-page-head' },
   el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t(page.labelKey)),
  )
  const body = el(deps, 'p', { className: 'dsd-stage-body' }, deps.t(`stage.body.${tabDef?.id ?? 'start'}`))
  const note = el(deps, 'p', { className: 'dsd-stage-note' }, deps.t('stage.note'))
  return el(deps, 'div', { className: 'dsd-page dsd-page-stage' }, head, body, note)
 }
}
