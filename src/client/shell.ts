/**
 * 整页面板：左侧导航 + 顶栏（标题 / 子标签 / 模型）+ 内容区 + 离线遮罩。
 *
 * 左侧导航是插件自己的页面级导航（首页 / 作品 / 四个工位）；宿主左栏仍是
 * 全局插件入口，两者职责不同：宿主切插件，这里切页面。
 */

import type { PageDef, PageId } from './nav.js'
import { findPage, PAGES } from './nav.js'
import { createHome } from './home.js'
import { createStage } from './stage.js'
import type { PptClient } from './ppt/client.js'
import type { StationClient } from './station/client.js'
import { createWorks } from './works.js'
import { renderIcon } from './icons.js'
import { installShortcuts } from './shortcuts.js'
import { placePill, prefersReduced } from './motion.js'
import type { ChatClient } from './chat/controller.js'
import { createSettingsPage } from './settings/page.js'
import type { PanelSnapshot, PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'
import type { ClientContext, FetchLike } from './types.js'

export interface PanelDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 chat: ChatClient
 ppt: PptClient
 station: StationClient
 fetchImpl?: FetchLike
 document?: Document
}

function el(deps: PanelDeps, tag: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function navItem(deps: PanelDeps, page: PageDef, active: boolean): unknown {
 const icon = renderIcon(deps.React, page.icon, 17)
 const onSelect = (): void => deps.store.setPage(page.id)
 return el(
  deps,
  'button',
  { key: page.id, className: 'dsd-nav-item', type: 'button', 'data-active': String(active), onClick: onSelect, 'aria-current': active ? 'page' : undefined },
  el(deps, 'span', { className: 'dsd-nav-icon' }, icon),
  el(deps, 'span', { className: 'dsd-nav-label' }, deps.t(page.labelKey)),
 )
}

function renderNav(deps: PanelDeps): unknown {
 const snapshot = deps.store.get()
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
 const workGroup = el(deps, 'div', { className: 'dsd-nav-group' }, el(deps, 'span', { className: 'dsd-nav-group-label' }, deps.t('nav.group.work')), el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }), ...main.map(page => navItem(deps, page, snapshot.page === page.id)))
 const stationGroup = el(
  deps,
  'div',
  { className: 'dsd-nav-group' },
  el(deps, 'span', { className: 'dsd-nav-group-label' }, deps.t('nav.group.station')),
  el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }),
  ...station.map(page => navItem(deps, page, snapshot.page === page.id)),
 )
 const foot = el(deps, 'div', { className: 'dsd-nav-foot' }, deps.t('nav.foot'))
 return el(deps, 'aside', { className: 'dsd-nav' }, head, workGroup, stationGroup, foot)
}

function renderTabs(deps: PanelDeps, page: PageDef): unknown {
 const snapshot = deps.store.get()
 const chatTabs = snapshot.page === 'home' && snapshot.chat.started
  ? [
    { id: 'chat', labelKey: 'home.tab.chat' },
    { id: 'trace', labelKey: 'home.tab.trace' },
    { id: 'stats', labelKey: 'home.tab.stats' },
   ]
  : []
 const tabs = chatTabs.length > 0 ? chatTabs : page.tabs
 if (tabs.length === 0) return null
 const active = chatTabs.length > 0 ? snapshot.chat.view : snapshot.tab[page.id]
 const buttons = tabs.map(tab =>
  el(
   deps,
   'button',
   {
    key: tab.id,
    className: 'dsd-tab',
    type: 'button',
    'data-active': String(tab.id === active),
    onClick: () => {
     if (chatTabs.length > 0) deps.chat.setView(tab.id as 'chat' | 'trace' | 'stats')
     else deps.store.setTab(page.id, tab.id)
    },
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

function renderPage(deps: PanelDeps, page: PageDef, Home: unknown, Works: unknown, Stage: unknown): unknown {
 if (page.id === 'home') return el(deps, Home)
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
export function createPanel(deps: PanelDeps): unknown {
 const Home = createHome(deps)
 const Works = createWorks(deps)
 const Stage = createStage({ React: deps.React, t: deps.t, store: deps.store, ppt: deps.ppt, station: deps.station, chat: deps.chat })
 const Settings = createSettingsPage({ React: deps.React, t: deps.t, store: deps.store, chat: deps.chat, ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }) })
 const scrollMemory = new Map<string, number>()
 const chrome = { pillsReady: false, mounted: false }
 return function Panel(): unknown {
  const [, setTick] = deps.React.useState(0)
  deps.React.useEffect(() => deps.store.subscribe(() => setTick(value => value + 1)), [])
  deps.React.useEffect(() => {
   const doc = deps.document ?? globalThis.document
   return installShortcuts(deps.store, doc)
  }, [])

  const snapshot = deps.store.get()
  const page = findPage(snapshot.page)
  deps.React.useEffect(() => {
   syncPanelChrome(deps.document ?? globalThis.document, chrome)
  }, [snapshot.page, snapshot.tab[snapshot.page], snapshot.chat.started, snapshot.chat.view])
  deps.React.useEffect(() => bindScrollMemory(deps.document ?? globalThis.document, page.id, scrollMemory), [snapshot.page])
  deps.React.useEffect(() => bindResizeSync(deps.document ?? globalThis.document), [])

  const content = renderPage(deps, page, Home, Works, Stage)
  const body = el(
   deps,
   'div',
   { className: 'dsd-scroll', 'data-page': page.id as PageId, 'data-reduced': String(prefersReduced()) },
   el(deps, 'div', { className: 'dsd-page-enter', key: page.id, 'data-chat': String(snapshot.page === 'home' && snapshot.chat.started) }, content),
  )
  return el(
   deps,
   'div',
   { className: 'dsd-root', 'data-state': snapshot.online ? 'online' : 'offline' },
   el(deps, 'div', { className: 'dsd-layout' }, renderNav(deps), el(deps, 'section', { className: 'dsd-main' }, renderTopBar(deps, page), body)),
   snapshot.online ? null : renderOffline(deps),
   deps.store.get().settingsOpen ? deps.React.createElement(Settings, null) : null,
  )
 }
}


