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
import { createWorks } from './works.js'
import { renderIcon } from './icons.js'
import { installShortcuts } from './shortcuts.js'
import { placePill, prefersReduced } from './motion.js'
import type { PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'

export interface PanelDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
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
 const workGroup = el(deps, 'div', { className: 'dsd-nav-group' }, el(deps, 'span', null, deps.t('nav.group.work')), el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }), ...main.map(page => navItem(deps, page, snapshot.page === page.id)))
 const stationGroup = el(
  deps,
  'div',
  { className: 'dsd-nav-group' },
  el(deps, 'span', null, deps.t('nav.group.station')),
  el(deps, 'span', { className: 'dsd-nav-pill', 'aria-hidden': true }),
  ...station.map(page => navItem(deps, page, snapshot.page === page.id)),
 )
 const foot = el(deps, 'div', { className: 'dsd-nav-foot' }, deps.t('nav.foot'))
 return el(deps, 'aside', { className: 'dsd-nav' }, head, workGroup, stationGroup, foot)
}

function renderTabs(deps: PanelDeps, page: PageDef): unknown {
 if (page.tabs.length === 0) return null
 const active = deps.store.get().tab[page.id]
 const buttons = page.tabs.map(tab =>
  el(
   deps,
   'button',
   { key: tab.id, className: 'dsd-tab', type: 'button', 'data-active': String(tab.id === active), onClick: () => deps.store.setTab(page.id, tab.id) },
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
 const settings = el(deps, 'button', { className: 'dsd-icon-btn', type: 'button', disabled: true, title: deps.t('top.settings.soon'), 'aria-label': deps.t('top.settings') }, '⚙')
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
      placePill(pill, active, ready)
    }
  }
  const tabs = doc?.querySelector?.('.dsd-tabs')
  const activeTab = tabs?.querySelector('.dsd-tab[data-active="true"]')
  placePill(tabs?.querySelector('.dsd-tab-pill'), activeTab, ready)
}

/**
 * 创建整页组件。
 *
 * @param deps - React、翻译、状态仓与可选 document。
 */
export function createPanel(deps: PanelDeps): unknown {
 const Home = createHome(deps)
 const Works = createWorks(deps)
 const Stage = createStage(deps)
 const scrollMemory = new Map<string, number>()
 let pillsReady = false
 let mounted = false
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
   const doc = deps.document ?? globalThis.document
   syncIndicators(doc, pillsReady)
   pillsReady = true
   if (mounted) (doc?.querySelector?.('[data-dsd-heading]') as HTMLElement | null | undefined)?.focus?.()
   mounted = true
  }, [snapshot.page, snapshot.tab[snapshot.page]])
  deps.React.useEffect(() => {
   const doc = deps.document ?? globalThis.document
   const scroller = doc?.querySelector?.('.dsd-scroll')
   if (scroller === undefined || scroller === null) return
   const save = (): void => {
    scrollMemory.set(page.id, scroller.scrollTop)
   }
   scroller.addEventListener('scroll', save, { passive: true })
   scroller.scrollTop = scrollMemory.get(page.id) ?? 0
   return () => scroller.removeEventListener('scroll', save)
  }, [snapshot.page])

  const content = renderPage(deps, page, Home, Works, Stage)
  const body = el(
   deps,
   'div',
   { className: 'dsd-scroll', 'data-page': page.id as PageId, 'data-reduced': String(prefersReduced()) },
   el(deps, 'div', { className: 'dsd-page-enter', key: page.id }, content),
  )
  return el(
   deps,
   'div',
   { className: 'dsd-root', 'data-state': snapshot.online ? 'online' : 'offline' },
   el(deps, 'div', { className: 'dsd-layout' }, renderNav(deps), el(deps, 'section', { className: 'dsd-main' }, renderTopBar(deps, page), body)),
   snapshot.online ? null : renderOffline(deps),
  )
 }
}


