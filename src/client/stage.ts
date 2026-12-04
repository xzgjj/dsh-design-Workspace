/**
 * 工位页（演示文稿 / 网页 / 图文卡片 / 文字）。
 *
 * 开始页结构固定为：标题 → 对话框 → 新建 / 打开 → 示例与最近作品。
 * 三个工位共用同一个 `NewProjectDialog`（同一壳、字段按 kind 切换），
 * 打开走作品库抽屉（复用 `/projects` 列表），不另写页面。
 */

import { findPage, showsStationStart, type PageId } from './nav.js'
import { emptyPayload } from '../shared/station-payload.js'
import { createPptWorkbench } from './ppt/workbench.js'
import type { PptClient, StyleCatalogView } from './ppt/client.js'
import { createStationWorkbench } from './station/view.js'
import type { StationClient } from './station/client.js'
import { readPrefs } from './design-prefs.js'
import { createNewProjectDialog, type NewProjectRequest } from './new-project.js'
import { createWorksDrawer } from './works-drawer.js'
import { openWork } from './open-work.js'
import { ensureInlineComponent } from './conversation/inline-host.js'
import { writeStationDraft } from './conversation/draft-store.js'
import { useStationWorkspace } from './station/workspace.js'
import { makeReadyBridge } from './conversation/chat-hooks.js'
import type { StationWorkspace } from './station/workspace.js'
import { browserDockArgs, useStationBrowser } from './station/browser-dock.js'
import type { InlineApi } from './conversation/inline-types.js'
import { stationProfile } from './station/profile.js'
import type { ChatClient } from './conversation/chat-client.js'
import { screenState } from './states.js'
import type { PanelStore } from './store.js'
import type { WorkbenchDeps } from './deps.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'

export interface StageDeps extends WorkbenchDeps {}

/** 四个内容工位的统一标识；开始页、模板页与文件页都按它分流。 */
type WorkKind = 'ppt' | 'page' | 'card' | 'text'

function el(deps: StageDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

/**
 * 工位里的对话就在工位里完成：不复制草稿、不切回首页。
 *
 * 早期实现用"写剪贴板 + 切首页"把用户赶回对话页，按键看起来能用、
 * 工作流却是断的（`docs/设计-工作台与工位.md` §3 明确禁止）。
 * 现在由 `createInlineChat` 在本页完成发送与流式渲染。
 */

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
async function createFrom(deps: StageDeps, request: NewProjectRequest): Promise<string> {
 if (request.kind === 'ppt') return createPptProject(deps, request)
 const payload = payloadOf(request) as Parameters<StationClient['create']>[2]
 const created = await deps.station.create(request.kind as 'page' | 'card' | 'text', request.title, payload)
 return created.meta.id
}

/** 空白请求：模板/主题之外的字段都给中性默认，避免弹窗里出现上一份工程的残留。 */
function blankRequest(kind: WorkKind, title: string): NewProjectRequest {
 return { kind, title, source: 'blueprint', brief: '', outline: [], themeId: '', blueprintId: '', templateId: '', styleId: '', aspect: kind === 'card' ? '3:4' : '16:9', words: 0, file: null, upload: null }
}

/** 模板视图：主题来自引擎目录；蓝图/范本没落地能力就如实说明，不做假按钮。 */
function renderTemplates(
 deps: StageDeps,
 kind: WorkKind,
 catalog: StyleCatalogView | null,
 busy: boolean,
 error: string,
 onApplyTheme: (themeId: string, name: string) => void,
): unknown {
 const themes = catalog?.themes ?? []
 const note =
  catalog === null
   ? deps.t('state.loading.title')
   : catalog.available
     ? deps.t('start.templates.note').replace('{themes}', String(themes.length)).replace('{blueprints}', String(catalog.blueprints.length)).replace('{templates}', String(catalog.templates.length))
     : catalog.reason ?? deps.t('start.templates.unavailable')
 return el(deps, 'div', { className: 'dsd-page dsd-page-start' },
  el(deps, 'header', { className: 'dsd-start-head' },
   el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t('tab.stage.templates')),
   el(deps, 'p', { className: 'dsd-start-lede' }, note),
  ),
  error === '' ? null : el(deps, 'p', { className: 'dsd-error', role: 'alert' }, error),
  themes.length === 0
   ? el(deps, 'p', { className: 'dsd-muted' }, deps.t('start.templates.empty'))
   : el(deps, 'div', { className: 'dsd-theme-grid' },
      ...themes.map(theme => el(deps, 'button', {
       key: theme.id,
       type: 'button',
       className: 'dsd-theme-card',
       disabled: busy,
       onClick: () => onApplyTheme(theme.id, theme.name),
      },
      el(deps, 'span', { className: 'dsd-theme-name' }, theme.name),
      el(deps, 'span', { className: 'dsd-theme-note' }, theme.note ?? theme.id),
      )),
     ),
  el(deps, 'p', { className: 'dsd-muted' }, deps.t('start.templates.caveat')),
 )
}

/** 一张工程卡：点开直接进编辑器，不再回首页。 */
function renderWorkCard(deps: StageDeps, work: ReturnType<PanelStore['get']>['works'][number]): unknown {
 return el(deps, 'button', {
  key: work.id,
  type: 'button',
  className: 'dsd-recent-card',
  onClick: () => openWork(deps.store, work),
 },
 el(deps, 'span', { className: 'dsd-recent-kind' }, deps.t(`kind.${work.kind}`)),
 el(deps, 'span', { className: 'dsd-recent-title' }, work.title),
 el(deps, 'time', { className: 'dsd-recent-time' }, new Date(work.updatedAt).toLocaleDateString()),
 )
}

/** 我的文件：本工位已有工程，点开直接进编辑器，不再回首页。 */
function renderFiles(deps: StageDeps, page: PageId, kind: WorkKind): unknown {
 const snapshot = deps.store.get()
 const items = snapshot.works.filter(work => work.kind === kind)
 const state = screenState({ loading: snapshot.worksLoading, hasData: items.length > 0, error: null })
 return el(deps, 'div', { className: 'dsd-page dsd-page-start' },
  el(deps, 'header', { className: 'dsd-start-head' },
   el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t('tab.stage.files')),
   el(deps, 'p', { className: 'dsd-start-lede' }, deps.t('start.files.lede')),
  ),
  state === 'loading'
   ? el(deps, 'p', { className: 'dsd-muted' }, deps.t('state.loading.title'))
   : state === 'empty'
    ? el(deps, 'p', { className: 'dsd-muted' }, deps.t('start.recent.empty'))
    : el(deps, 'div', { className: 'dsd-recent-grid' }, ...items.map(work => renderWorkCard(deps, work))),
 )
}

/** 开始页的状态与两个创建动作；渲染函数只读它，不再自己持有 setter。 */
interface StartState {
 busy: boolean
 error: string
 catalog: StyleCatalogView | null
 onCreate: (request: NewProjectRequest) => void
 onApplyTheme: (themeId: string, name: string) => void
 Inline: unknown
 /** 右栏新建表单的组件类型；已在 hook 里按 kind 缓存，重渲染不重挂。 */
 Dialog: unknown
 workspace: StationWorkspace
 /** 右侧固定轨道与浏览器列（网页开始页也有，P26）。 */
 browser: ReturnType<typeof useStationBrowser>
 /** 内联对话挂载后把发送面交给浏览器批注。 */
 onReady: (api: InlineApi) => void
}

/** 开始页两个动作共用的 setter；抽到模块级以后 hook 只剩声明与装配。 */
interface StartSets {
 setBusy: (value: boolean) => void
 setError: (value: string) => void
}

function failOf(reason: unknown): string {
 return reason instanceof Error ? reason.message : String(reason)
}

/** 新建：成功后统一走 `openWork`（选中 + 进工位同帧完成），再刷新列表。 */
function createRequest(deps: StageDeps, request: NewProjectRequest, sets: StartSets): void {
 sets.setBusy(true)
 sets.setError('')
 void createFrom(deps, request)
  .then(id => {
   openWork(deps.store, { id, kind: request.kind })
   void deps.store.loadWorks()
  })
  .catch((reason: unknown) => sets.setError(failOf(reason)))
  .finally(() => sets.setBusy(false))
}

/** 主题卡：先建一份空白工程，再把主题写成 op（失败时留在工位里显示原因，不回首页）。 */
function applyThemeRequest(deps: StageDeps, kind: WorkKind, themeId: string, name: string, sets: StartSets): void {
 sets.setBusy(true)
 sets.setError('')
 void createFrom(deps, blankRequest(kind, name))
  .then(async id => {
   const project = await deps.ppt.load(id)
   await deps.ppt.applyOps(id, project.meta.revision, [{ type: 'set-theme', themeId, scope: 'deck' }])
   openWork(deps.store, { id, kind })
   void deps.store.loadWorks()
  })
  .catch((reason: unknown) => sets.setError(failOf(reason)))
  .finally(() => sets.setBusy(false))
}

/** 主题目录：取不到就标记不可用，模板页如实说明原因。 */
function useStyleCatalog(deps: StageDeps): StyleCatalogView | null {
 const [catalog, setCatalog] = deps.React.useState<StyleCatalogView | null>(null)
 deps.React.useEffect(() => {
  let alive = true
  void deps.ppt.styles().then(next => { if (alive) setCatalog(next) }).catch(() => {
   if (alive) setCatalog({ available: false, themes: [], blueprints: [], templates: [], reason: null })
  })
  return () => { alive = false }
 }, [])
 return catalog
}

/** 开始页的常驻对话与右侧停靠列；批注等会话 id 回来后再发。 */
function useStartDock(deps: StageDeps, kind: WorkKind): {
 Inline: unknown
 workspace: StationWorkspace
 browser: ReturnType<typeof useStationBrowser>
 onReady: (api: InlineApi) => void
} {
 const React = deps.React
 // 组件实例只建一次：每帧新建组件类型会让输入框重挂、丢焦点。
 const inlineRef = React.useRef<unknown>(null)
 // 工具建稿成功（ppt_create 等）就切到工作台：正文声称"已建好"不触发跳页。
 const Inline = ensureInlineComponent({
  ...deps,
  onProject: (id: string, kind: 'ppt' | 'page' | 'card' | 'text') => openWork(deps.store, { id, kind }),
 }, inlineRef)
 const workspace = useStationWorkspace({
  ...deps,
  embedded: true,
  // 工具建稿（含网页工位）后统一进工作台，而不是停在开始页。
  onProject: (id: string | null) => { if (id !== null) openWork(deps.store, { id, kind }) },
 })
 const inlineApiRef = React.useRef<InlineApi | null>(null)
 const pendingRef = React.useRef<string>('')
 const browser = useStationBrowser(browserDockArgs(deps, {
  kind: kind === 'page' ? 'page' : 'text',
  inlineApiRef,
  pendingRef,
  // 开始页的对话常驻，不存在“先打开对话”这一步。
  openChat: () => {},
  // 首页网页保留工作区入口；默认收起，用户点右缘再展开。
  showWorkspace: true,
 }), workspace.panel)
 const onReady = makeReadyBridge(inlineApiRef, pendingRef)
 return { Inline, workspace, browser, onReady }
}

/** 右栏新建表单：同样常驻，切工位时才重建，避免把上一页字段默认带过来。 */
function useNewProjectPanel(deps: StageDeps, kind: WorkKind, catalog: StyleCatalogView | null, sets: StartSets): unknown {
 const React = deps.React
 const dialogRef = React.useRef<{ kind: WorkKind | ''; component: unknown }>({ kind: '', component: null })
 const catalogRef = React.useRef<StyleCatalogView | null>(catalog)
 catalogRef.current = catalog
 if (dialogRef.current.kind === kind) return dialogRef.current.component
 dialogRef.current = {
  kind,
  component: createNewProjectDialog({
   React,
   t: deps.t,
   kind,
   prefs: readPrefs(),
   variant: 'panel',
   styles: () => catalogRef.current ?? undefined,
   onCreate: request => createRequest(deps, request, sets),
   onClose: () => deps.store.setNewOpen(false),
  }),
 }
 return dialogRef.current.component
}

function useStartState(deps: StageDeps, kind: WorkKind): StartState {
 const React = deps.React
 const [busy, setBusy] = React.useState(false)
 const [error, setError] = React.useState('')
 const catalog = useStyleCatalog(deps)
 const sets: StartSets = { setBusy, setError }
 const dock = useStartDock(deps, kind)
 const Dialog = useNewProjectPanel(deps, kind, catalog, sets)

 return {
  busy,
  error,
  catalog,
  onCreate: request => createRequest(deps, request, sets),
  onApplyTheme: (themeId, name) => applyThemeRequest(deps, kind, themeId, name, sets),
  Inline: dock.Inline,
  Dialog,
  workspace: dock.workspace,
  browser: dock.browser,
  onReady: dock.onReady,
 }
}

/** 示例卡：只填草稿，不发送——发不发由用户决定。工位写自己的草稿，首页写全局草稿。 */
function renderExamples(deps: StageDeps, page: PageId, kind: WorkKind): unknown {
 const fill = (value: string): void => {
  if (page === 'home' || page === 'works') deps.store.setDraft(value)
  else writeStationDraft(page, value)
 }
 return el(deps, 'section', { className: 'dsd-start-examples' },
  el(deps, 'h2', null, deps.t('start.examples.title')),
  el(deps, 'div', { className: 'dsd-chips' },
   ...(EXAMPLES[kind] ?? []).map((example, index) => el(deps, 'button', {
    key: `example-${index}`,
    type: 'button',
    className: 'dsd-chip-btn',
    onClick: () => fill(example),
   }, example)),
  ),
 )
}

/** 工位标记，压在标题左侧的玻璃小方块里。 */
const HERO_GLYPH: Record<WorkKind, string> = { page: '▤', ppt: '◫', card: '▭', text: '¶' }

/** 右栏：收起时列出可用入口，展开时挂新建表单。 */
function startRail(deps: StageDeps, args: {
 kind: WorkKind
 Dialog: unknown
 railOpen: boolean
 head: string
 hint: string
}): unknown {
 const { kind, Dialog, railOpen, head, hint } = args
 const routes = kind === 'ppt' ? ['blueprint', 'import', 'pptx'] : ['blueprint']
 return el(deps, 'aside', { className: 'dsd-start-rail', 'data-open': String(railOpen), 'aria-label': head },
  el(deps, 'div', { className: 'dsd-start-rail-head' },
   el(deps, 'div', { className: 'dsd-start-rail-title' },
    el(deps, 'h2', { id: 'dsd-start-new-title' }, head),
    el(deps, 'p', { className: 'dsd-start-rail-note' }, hint),
   ),
   el(deps, 'button', {
    type: 'button',
    className: 'dsd-btn dsd-btn-primary dsd-start-new',
    'aria-expanded': String(railOpen),
    'aria-controls': 'dsd-start-new-title',
    onClick: () => deps.store.setNewOpen(!railOpen),
   }, deps.t(railOpen ? 'start.new.collapse' : 'start.new')),
  ),
  railOpen
   ? deps.React.createElement(Dialog, null)
   : el(deps, 'ul', { className: 'dsd-start-rail-routes' },
      ...routes.map(id => el(deps, 'li', { key: id, className: 'dsd-start-rail-route' },
       el(deps, 'span', { className: 'dsd-start-rail-dot', 'aria-hidden': 'true' }, '·'),
       deps.t(id === 'import' ? 'new.tab.import' : id === 'pptx' ? 'new.tab.pptx' : 'new.tab.blueprint'),
      )),
     ),
 )
}

/** 开始页正文：标识、错误提示、常驻对话与示例。 */
function startMain(deps: StageDeps, page: PageId, kind: WorkKind, state: StartState): unknown {
 return el(deps, 'section', { className: 'dsd-start-main' },
  el(deps, 'header', { className: 'dsd-start-head' },
   el(deps, 'div', { className: 'dsd-start-ident' },
    el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t(findPage(page).labelKey)),
    el(deps, 'span', { className: 'dsd-start-icon', 'aria-hidden': 'true' }, HERO_GLYPH[kind]),
   ),
  ),
  state.error === '' ? null : el(deps, 'p', { className: 'dsd-error', role: 'alert' }, state.error),
  state.Inline === null
   ? el(deps, 'p', { className: 'dsd-start-offline' }, deps.t('start.composer.offline'))
   : el(deps, 'div', { className: 'dsd-start-chat' }, deps.React.createElement(state.Inline, {
      session: state.workspace.session,
      onBusy: state.workspace.setChatBusy,
      onReady: state.onReady,
     })),
  renderExamples(deps, page, kind),
 )
}

function renderStartBody(deps: StageDeps, page: PageId, kind: WorkKind, state: StartState): unknown {
 const profile = stationProfile(kind)
 const showRail = profile.rail === 'side'
 const head = deps.t(kind === 'ppt' ? 'new.head.ppt' : 'new.head.station')
 const hint = deps.t(kind === 'ppt' ? 'new.hint.ppt' : 'new.hint.station')
 const rootStyle = { gridTemplateColumns: profile.columns, maxWidth: profile.maxWidth, ...(showRail ? {} : { margin: '0 auto' }) }
 const pageNode = el(deps, 'div', { className: `dsd-page dsd-page-start dsd-start-fill${showRail ? ' dsd-start-split' : ' dsd-start-center'}`, 'data-station': kind, style: rootStyle },
  startMain(deps, page, kind, state),
  showRail ? startRail(deps, { kind, Dialog: state.Dialog, railOpen: deps.store.get().newOpen, head, hint }) : null,
 )
 const shellStyle = state.browser.width > 0 ? { '--dsd-dock-w': `${String(state.browser.width)}px` } : undefined
 const Drawer = createWorksDrawer({ React: deps.React, t: deps.t, store: deps.store })
 return el(deps, 'div', {
  className: 'dsd-start-shell',
  'data-station': kind,
  'data-dock': String(state.browser.dock.open),
  style: shellStyle,
 },
  el(deps, 'div', { className: 'dsd-start-shell-main' }, pageNode),
  state.browser.dockNode,
  state.browser.rail,
  deps.React.createElement(Drawer, null),
 )
}

/** 开始页：标题 → 工位内对话 → 新建/打开 → 示例与最近。 */
function renderStart(deps: StageDeps, page: PageId): unknown {
 // 网页是对话优先：不保留“开始/模板”页签，旧偏好也一律回到对话开始页。
 const view = page === 'page' ? 'start' : (deps.store.get().tab[page] ?? 'start')
 const kind: WorkKind = page === 'page' || page === 'card' || page === 'text' ? page : 'ppt'
 const state = useStartState(deps, kind)
 if (view === 'templates') return renderTemplates(deps, kind, state.catalog, state.busy, state.error, state.onApplyTheme)
 if (view === 'files') return renderFiles(deps, page, kind)
 return renderStartBody(deps, page, kind, state)
}

/** 工位页该用哪个工作台；`null` 表示留在开始/模板/文件页。 */
type WorkbenchKey = 'ppt' | 'page' | 'card' | 'text' | 'canvas'

function workbenchOf(pageId: PageId, hasProject: boolean): WorkbenchKey | null {
 if (pageId === 'canvas' || pageId === 'text') return pageId
 if (!hasProject) return null
 if (pageId === 'ppt' || pageId === 'page' || pageId === 'card') return pageId
 return null
}

/** 非编辑态：开始页或"该页签尚未有编辑器"的说明页。 */
function renderStationFallback(deps: StageDeps, page: ReturnType<typeof findPage>, snapshot: ReturnType<PanelStore['get']>): unknown {
 const tab = snapshot.tab[page.id]
 // 网页工位没有页签：旧偏好可能还停在 templates，不能让空选择落进“尚未有编辑器”占位页。
 if (showsStationStart(page.id, snapshot.selectedProject, tab)) return renderStart(deps, page.id)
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

/**
 * 创建工位页组件。
 *
 * @param deps - React、翻译、状态仓与 HTTP 客户端。
 */
export function createStage(deps: StageDeps): unknown {
 const chatPart = deps.chat === undefined ? {} : { chat: deps.chat }
 const sessionPart = deps.sessions === undefined ? {} : { sessions: deps.sessions }
 const components: Record<WorkbenchKey, unknown> = {
  ppt: createPptWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.ppt, fetchImpl: deps.fetchImpl, ...chatPart, ...sessionPart }),
  page: createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, fetchImpl: deps.fetchImpl, kind: 'page', ...chatPart, ...sessionPart, ...(deps.openPreview === undefined ? {} : { openPreview: deps.openPreview }) }),
  card: createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, fetchImpl: deps.fetchImpl, kind: 'card', ...chatPart, ...sessionPart }),
  text: createStationWorkbench({ React: deps.React, t: deps.t, store: deps.store, client: deps.station, fetchImpl: deps.fetchImpl, kind: 'text', ...chatPart, ...sessionPart }),
  // 画布不在这里渲染：它的 iframe 常驻在面板层（`shell.ts`），这里只留一个空位，
  // 否则切页会随 `key` 一起销毁 iframe，把 300ms 防抖窗口里的改动吃掉。
  canvas: () => null,
 }
 return function Stage(): unknown {
  const snapshot = deps.store.get()
  const page = findPage(snapshot.page)
  if (page.group !== 'station') return null
  const key = workbenchOf(page.id, snapshot.selectedProject !== null)
  if (key !== null) return deps.React.createElement(components[key], null)
  return renderStationFallback(deps, page, snapshot)
 }
}
