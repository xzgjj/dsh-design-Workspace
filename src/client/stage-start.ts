/**
 * 工位开始页：标题 → 工位内对话 → 新建 / 打开 → 示例与最近作品。
 *
 * 拆分自 stage.ts；只负责"没有工程时"的界面与两个创建动作，
 * 工程建好以后由 stage.ts 切到对应工作台。
 */

import { findPage, type PageId } from './nav.js'
import type { StyleCatalogView } from './ppt/client.js'
import { readPrefs } from './design-prefs.js'
import { createNewProjectDialog, type NewProjectRequest } from './new-project.js'
import { createWorksDrawer } from './works-drawer.js'
import { openWork } from './open-work.js'
import { ensureInlineComponent } from './conversation/inline-host.js'
import { writeStationDraft } from './conversation/draft-store.js'
import { useStationWorkspace, type StationWorkspace } from './station/workspace.js'
import { makeReadyBridge } from './conversation/chat-hooks.js'
import { browserDockArgs, useStationBrowser } from './station/browser-dock.js'
import type { InlineApi } from './conversation/inline-types.js'
import { stationProfile } from './station/profile.js'
import { screenState } from './states.js'
import type { PanelStore } from './store.js'
import { el, EXAMPLES, blankRequest, type StageDeps, type WorkKind } from './stage-shared.js'
import { createFrom } from './stage-project.js'

/**
 * 工位里的对话就在工位里完成：不复制草稿、不切回首页。
 *
 * 早期实现用"写剪贴板 + 切首页"把用户赶回对话页，按键看起来能用、
 * 工作流却是断的（`docs/设计-工作台与工位.md` §3 明确禁止）。
 * 现在由 `createInlineChat` 在本页完成发送与流式渲染。
 */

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
export function renderStart(deps: StageDeps, page: PageId): unknown {
 // 网页是对话优先：不保留“开始/模板”页签，旧偏好也一律回到对话开始页。
 const view = page === 'page' ? 'start' : (deps.store.get().tab[page] ?? 'start')
 const kind: WorkKind = page === 'page' || page === 'card' || page === 'text' ? page : 'ppt'
 const state = useStartState(deps, kind)
 if (view === 'templates') return renderTemplates(deps, kind, state.catalog, state.busy, state.error, state.onApplyTheme)
 if (view === 'files') return renderFiles(deps, page, kind)
 return renderStartBody(deps, page, kind, state)
}
