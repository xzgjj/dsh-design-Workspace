/**
 * 整页面板：左侧导航 + 顶栏（标题 / 子标签 / 模型）+ 内容区 + 离线遮罩。
 *
 * 左侧导航是插件自己的页面级导航（首页 / 作品 / 四个工位）；宿主左栏仍是
 * 全局插件入口，两者职责不同：宿主切插件，这里切页面。
 */

import type { PageDef, PageId } from './nav.js'
import type { NavMode } from './nav.js'
import { findPage, navMode, PAGES } from './nav.js'
import { createStage } from './stage.js'
import { createCanvasHost } from './canvas/view.js'
import { needsPageLayer } from './canvas-layer.js'
import type { PptClient } from './ppt/client.js'
import type { StationClient } from './station/client.js'
import type { ChatClient } from './conversation/chat-client.js'
import { createWorks } from './works.js'
import { renderIcon } from './icons.js'
import { installShortcuts } from './shortcuts.js'
import { placePill, prefersReduced } from './motion.js'
import { createConversationPage } from './conversation/view.js'
import { createSettingsPage } from './settings/page.js'
import type { PanelSnapshot, PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'
import type { ClientContext, FetchLike } from './types.js'
import type { WorkbenchDeps } from './deps.js'

export interface PanelDeps extends WorkbenchDeps {
 document?: Document
}

function el(deps: PanelDeps, tag: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function navItem(deps: PanelDeps, page: PageDef, active: boolean, mode: NavMode): unknown {
 const icon = renderIcon(deps.React, page.icon, 17)
 const onSelect = (): void => deps.store.setPage(page.id)
 const label = deps.t(page.labelKey)
 // 收成图标轨后文字被收合，悬停/聚焦时由气泡补上页面名；展开态不需要，避免多一层节点。
 const tip = mode === 'rail' ? el(deps, 'span', { className: 'dsd-nav-tip', 'aria-hidden': true }, label) : null
 return el(
  deps,
  'button',
  {
   key: page.id,
   className: 'dsd-nav-item',
   type: 'button',
   'data-active': String(active),
   'data-home': page.id === 'home' ? 'true' : undefined,
   'aria-label': label,
   'aria-current': active ? 'page' : undefined,
   onClick: onSelect,
  },
  el(deps, 'span', { className: 'dsd-nav-icon' }, icon),
  el(deps, 'span', { className: 'dsd-nav-label' }, label),
  tip,
 )
}

function renderNav(deps: PanelDeps): unknown {
 const snapshot = deps.store.get()
 const mode = navMode(findPage(snapshot.page))
 const main = PAGES.filter(page => page.group === 'main')
 const station = PAGES.filter(page => page.group === 'station')
 const head = el(
  deps,
  'div',
  { className: 'dsd-nav-head' },
  el(deps, 'span', { className: 'dsd-nav-mark' }, '◈'),
  el(deps, 'span', { className: 'dsd-nav-title' }, deps.t('top.title.home')),
 )
 // 组标题必须带专属类名：`> span` 这类泛化选择器会连胶囊一起命中，
 // 把绝对定位的胶囊变成流内元素（position/width 双错位）。
 const workGroup = el(deps, 'div', { className: 'dsd-nav-group' }, el(deps, 'span', { className: 'dsd-nav-group-label' }, deps.t('nav.group.work')), el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }), ...main.map(page => navItem(deps, page, snapshot.page === page.id, mode)))
 const stationGroup = el(
  deps,
  'div',
  { className: 'dsd-nav-group' },
  el(deps, 'span', { className: 'dsd-nav-group-label' }, deps.t('nav.group.station')),
  el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }),
  ...station.map(page => navItem(deps, page, snapshot.page === page.id, mode)),
 )
 const foot = el(deps, 'div', { className: 'dsd-nav-foot' }, deps.t('nav.foot'))
 return el(deps, 'aside', { className: 'dsd-nav', 'data-mode': mode }, head, workGroup, stationGroup, foot)
}

function renderTabs(deps: PanelDeps, page: PageDef): unknown {
 const snapshot = deps.store.get()
 // 打开作品后画的是"这份作品的工作台"：开始/模板属于新建，收起，避免两套入口并存。
 if (page.group === 'station' && snapshot.selectedProject !== null) return null
 // 对话页的子页签由 vendor 工作台自己渲染，这层只画工位页的标签。
 const tabs = page.tabs
 if (tabs.length === 0) return null
 const active = snapshot.tab[page.id]
 const buttons = tabs.map(tab =>
  el(
   deps,
   'button',
   {
    key: tab.id,
    className: 'dsd-tab',
    type: 'button',
    'data-active': String(tab.id === active),
    onClick: () => deps.store.setTab(page.id, tab.id),
   },
   deps.t(tab.labelKey),
  ),
 )
 return el(deps, 'div', { className: 'dsd-tabs', role: 'tablist' }, el(deps, 'span', { className: 'dsd-tab-pill', 'aria-hidden': true }), ...buttons)
}

function renderActions(deps: PanelDeps, page: PageDef): unknown {
 const snapshot = deps.store.get()
 const model = snapshot.status?.model.current ?? null
 const searchVisible = page.id === 'works'
 const search = searchVisible
  ? el(deps, 'input', {
     id: 'dsd-search',
     className: 'dsd-search',
     type: 'search',
     placeholder: deps.t('works.search.placeholder'),
     value: snapshot.query,
     'aria-label': deps.t('works.search.placeholder'),
     onChange: (event: unknown) => deps.store.setQuery((event as { target: { value: string } }).target.value),
    })
  : null
 const chip = el(
  deps,
  'span',
  { className: 'dsd-chip', 'data-on': String(model !== null) },
  el(deps, 'span', { className: 'dsd-chip-dot' }),
  model === null ? deps.t('top.model.none') : `${model.provider} · ${model.model}`,
 )
 const settings = el(deps, 'button', {
  className: 'dsd-icon-btn',
  type: 'button',
  title: deps.t('top.settings'),
  'aria-label': deps.t('top.settings'),
  onClick: () => deps.store.setSettings(true),
 }, '⚙')
 return el(deps, 'div', { className: 'dsd-top-actions' }, search, chip, settings)
}

function renderTopBar(deps: PanelDeps, page: PageDef): unknown {
 const titleKey = page.id === 'home' ? 'top.title.home' : page.labelKey
 const title = el(deps, 'span', { className: 'dsd-top-title' }, deps.t(titleKey))
 return el(deps, 'header', { className: 'dsd-top' }, title, renderTabs(deps, page), el(deps, 'div', { className: 'dsd-top-spacer' }), renderActions(deps, page))
}

function renderOffline(deps: PanelDeps): unknown {
 const retry = el(deps, 'button', { type: 'button', onClick: () => void deps.store.refresh() }, deps.t('home.offline.action'))
 return el(
  deps,
  'div',
  { className: 'dsd-overlay' },
  el(
   deps,
   'div',
   { className: 'dsd-dialog', role: 'dialog', 'aria-modal': 'true' },
   el(deps, 'h2', null, deps.t('home.offline.title')),
   el(deps, 'p', null, deps.t('home.offline.body')),
   retry,
  ),
 )
}

function renderPage(deps: PanelDeps, page: PageDef, Conversation: unknown, Works: unknown, Stage: unknown): unknown {
 if (page.id === 'home') return el(deps, Conversation)
 if (page.id === 'works') return el(deps, Works)
 return el(deps, Stage)
}

/**
 * 把导航与标签的共享胶囊对齐到当前选中项。
 *
 * 用 `querySelector` 而非 React ref：两组导航各有一枚胶囊，按"活动项的父组"
 * 找同组胶囊，避免两组互相抢第一个节点。测试桩没有 DOM API 时静默跳过。
 */
function syncIndicators(doc: Document | undefined, ready: boolean): void {
  const groups = doc?.querySelectorAll?.('.dsd-nav-group')
  if (groups !== undefined) {
    for (let index = 0; index < groups.length; index += 1) {
      const group = groups[index]
      const active = group?.querySelector('[data-active="true"]')
      const pill = group?.querySelector('.dsd-nav-pill')
      placePill(pill, active, ready, true)
    }
  }
  const tabs = doc?.querySelector?.('.dsd-tabs')
  const activeTab = tabs?.querySelector('.dsd-tab[data-active="true"]')
  placePill(tabs?.querySelector('.dsd-tab-pill'), activeTab, ready)
}

/** 窗口尺寸变了（含 1180/980 断点换栏宽）胶囊必须重贴，否则宽度停在旧值。 */
function bindResizeSync(doc: Document | undefined): () => void {
  const win = globalThis.window
  if (typeof win?.addEventListener !== 'function') return () => {}
  const onResize = (): void => syncIndicators(doc, false)
  win.addEventListener('resize', onResize)
  return () => win.removeEventListener('resize', onResize)
}

interface ChromeState {
 pillsReady: boolean
 mounted: boolean
}

/** 切页后同步共享胶囊，并把焦点落到新页标题；首帧不抢焦点。 */
function syncPanelChrome(doc: Document | undefined, state: ChromeState): void {
 syncIndicators(doc, state.pillsReady)
 state.pillsReady = true
 if (state.mounted) (doc?.querySelector?.('[data-dsd-heading]') as HTMLElement | null | undefined)?.focus?.()
 state.mounted = true
}

/** 记住并恢复每页滚动位置；返回解绑函数。 */
function bindScrollMemory(doc: Document | undefined, pageId: string, memory: Map<string, number>): () => void {
 const scroller = doc?.querySelector?.('.dsd-scroll') as (HTMLElement | null | undefined)
 if (scroller === null || scroller === undefined) return () => {}
 const save = (): void => {
  memory.set(pageId, scroller.scrollTop)
 }
 scroller.addEventListener('scroll', save, { passive: true })
 scroller.scrollTop = memory.get(pageId) ?? 0
 return () => scroller.removeEventListener('scroll', save)
}

/**
 * 创建整页组件。
 *
 * @param deps - React、翻译、状态仓与可选 document。
 */
/** 订阅 store 并用 tick 触发重渲染；这是面板唯一的"脏标记"。 */
function usePanelTick(deps: PanelDeps): void {
 const [, setTick] = deps.React.useState(0)
 deps.React.useEffect(() => deps.store.subscribe(() => setTick(value => value + 1)), [])
}

/** 快捷键、chrome 同步、滚动记忆与宽度同步；四者互不依赖，一起在挂载期注册。 */
function usePanelEffects(deps: PanelDeps, chrome: { pillsReady: boolean; mounted: boolean }, scrollMemory: Map<string, number>): void {
 const snapshot = deps.store.get()
 const page = findPage(snapshot.page)
 deps.React.useEffect(() => {
   const doc = deps.document ?? globalThis.document
   return installShortcuts(deps.store, doc)
 }, [])
 deps.React.useEffect(() => {
   syncPanelChrome(deps.document ?? globalThis.document, chrome)
 }, [snapshot.page, snapshot.tab[snapshot.page]])
 deps.React.useEffect(() => bindScrollMemory(deps.document ?? globalThis.document, page.id, scrollMemory), [snapshot.page])
 deps.React.useEffect(() => bindResizeSync(deps.document ?? globalThis.document), [])
}

/** 外壳骨架：导航 + 顶栏 + 滚动区；离线提示与设置浮层按状态挂载。 */
function renderPanelFrame(deps: PanelDeps, snapshot: ReturnType<PanelStore['get']>, page: ReturnType<typeof findPage>, content: unknown, Settings: unknown, CanvasHost: unknown): unknown {
 // 工位组满高：开始页四站 + 结构/卡片/文字编辑页；PPT 编辑页保持自己的栅格。
 // 首页、作品库与画布不加这层，避免改变已验收的版式。
 const fill = page.group === 'station' && (snapshot.selectedProject === null || page.id === 'page' || page.id === 'card' || page.id === 'text')
 const onCanvas = page.id === 'canvas'
 return el(
  deps,
  'div',
  { className: 'dsd-root', 'data-state': snapshot.online ? 'online' : 'offline' },
  el(
   deps,
   'div',
   { className: 'dsd-layout' },
   renderNav(deps),
   el(
    deps,
    'section',
    { className: 'dsd-main' },
    renderTopBar(deps, page),
    el(
     deps,
     'div',
     { className: 'dsd-scroll', 'data-page': page.id as PageId, 'data-fill': String(fill), 'data-reduced': String(prefersReduced()), 'data-canvas': String(onCanvas) },
     // 画布宿主放在面板层、且不随页面 key 重建：切页只改 display，300ms 防抖窗口不会被打断。
     el(deps, CanvasHost, { visible: onCanvas }),
     // 画布页整页就是宿主：再叠一层空的页面层会盖住 iframe，把所有点击吃掉（见 canvas-layer.ts）。
     needsPageLayer(page.id)
       ? el(deps, 'div', { className: 'dsd-page-enter', key: page.id, 'data-chat': String(page.id === 'home'), 'data-fill': String(fill) }, content)
       : null,
    ),
   ),
  ),
  snapshot.online ? null : renderOffline(deps),
  snapshot.settingsOpen ? deps.React.createElement(Settings, null) : null,
 )
}

export function createPanel(deps: PanelDeps): unknown {
 const Conversation = createConversationPage({ React: deps.React, t: deps.t, fetchImpl: deps.fetchImpl, ...(deps.chat === undefined ? {} : { chat: deps.chat }), ...(deps.sessions === undefined ? {} : { sessions: deps.sessions }) })
 const Works = createWorks(deps)
 const Stage = createStage({ React: deps.React, t: deps.t, store: deps.store, fetchImpl: deps.fetchImpl, ppt: deps.ppt, station: deps.station, ...(deps.chat === undefined ? {} : { chat: deps.chat }), ...(deps.sessions === undefined ? {} : { sessions: deps.sessions }), ...(deps.openPreview === undefined ? {} : { openPreview: deps.openPreview }) })
 // 画布宿主只建一次：整块面板挂载期内它常驻，切页只切可见性。
 const CanvasHost = createCanvasHost({
  React: deps.React,
  t: deps.t,
  store: deps.store,
  ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
 })
 const Settings = createSettingsPage({
  React: deps.React,
  t: deps.t,
  store: deps.store,
  ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
  ...(deps.sessions === undefined ? {} : { pickFolder: (initial: string) => deps.sessions?.pickFolder(initial) ?? Promise.resolve(null) }),
 })
 const scrollMemory = new Map<string, number>()
 const chrome = { pillsReady: false, mounted: false }
 return function Panel(): unknown {
  usePanelTick(deps)
  usePanelEffects(deps, chrome, scrollMemory)
  const snapshot = deps.store.get()
  const page = findPage(snapshot.page)
  const content = renderPage(deps, page, Conversation, Works, Stage)
  return renderPanelFrame(deps, snapshot, page, content, Settings, CanvasHost)
 }
}


