/**
 * 作品页：顶部标签按类型过滤，搜索词叠加过滤。
 *
 * 列表来自 `/projects`（P1 接真实仓储），空态给一个明确的"做一份演示文稿"入口。
 */

import type { ProjectSummary } from '../shared/contract.js'
import { renderIcon } from './icons.js'
import type { IconName } from './icons.js'
import type { PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'
import { filterWorks, formatUpdated, tabToKind } from './view-state.js'

export interface WorksDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
}

const KIND_ICON: Record<string, IconName> = { ppt: 'deck', page: 'page', card: 'card', text: 'text' }

function el(deps: WorksDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function kindLabel(deps: WorksDeps, work: ProjectSummary): string {
 return deps.t(`kind.${work.kind}`)
}

function workCard(deps: WorksDeps, work: ProjectSummary): unknown {
 const glyph = el(deps, 'span', { className: 'dsd-cover-glyph' }, renderIcon(deps.React, KIND_ICON[work.kind] ?? 'works', 44))
 const cover = el(
  deps,
  'div',
  { className: 'dsd-cover' },
  glyph,
  el(deps, 'span', { className: 'dsd-cover-tag' }, kindLabel(deps, work)),
 )
 const title = el(deps, 'p', { className: 'dsd-work-title' }, work.title)
 const meta = el(deps, 'p', { className: 'dsd-work-meta' }, deps.t('works.meta', { pages: work.slideCount, time: formatUpdated(work.updatedAt) }))
 return el(
  deps,
  'button',
  {
   className: 'dsd-work',
   type: 'button',
   onClick: () => {
    deps.store.setSelectedProject(work.id)
    deps.store.setPage(work.kind)
   },
   id: `dsd-work-${work.id}`,
  },
  cover,
  el(deps, 'div', { className: 'dsd-work-body' }, title, meta),
 )
}

function renderSkeleton(deps: WorksDeps): unknown {
 const cards = [0, 1, 2, 3].map(index => el(deps, 'div', { key: `s${index}`, className: 'dsd-work-skeleton' }, el(deps, 'div', { className: 'dsd-work-skeleton-cover' }), el(deps, 'div', { className: 'dsd-work-skeleton-line' })))
 return el(deps, 'div', { className: 'dsd-grid', 'data-cols': '4', 'aria-busy': 'true' }, ...cards)
}

function renderEmpty(deps: WorksDeps, searching: boolean): unknown {
 if (searching) {
  const query = deps.store.get().query
  return el(
   deps,
   'div',
   { className: 'dsd-empty' },
   el(deps, 'h3', null, deps.t('works.search.none', { query })),
   el(deps, 'button', { className: 'dsd-link', type: 'button', onClick: () => deps.store.setQuery('') }, deps.t('works.search.clear')),
  )
 }
 const cta = el(deps, 'button', { className: 'dsd-cta', type: 'button', onClick: () => deps.store.setPage('ppt') }, deps.t('works.empty.action'))
 return el(
  deps,
  'div',
  { className: 'dsd-empty' },
  el(deps, 'div', { className: 'dsd-empty-mark' }, '◇'),
  el(deps, 'h3', null, deps.t('works.empty.title')),
  el(deps, 'p', null, deps.t('works.empty.body')),
  cta,
 )
}

/**
 * 创建作品页组件。
 *
 * @param deps - React、翻译与状态仓。
 */
export function createWorks(deps: WorksDeps): unknown {
 return function Works(): unknown {
  const snapshot = deps.store.get()
  const tab = snapshot.tab.works
  const hits = filterWorks(snapshot.works, tabToKind(tab), snapshot.query)
  const heading = el(deps, 'div', { className: 'dsd-page-head' }, el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t('nav.works')), el(deps, 'p', null, deps.t('works.subtitle')))
  const count = el(deps, 'span', { className: 'dsd-count' }, deps.t('works.count', { count: hits.length }))
  if (snapshot.worksLoading) return el(deps, 'div', { className: 'dsd-page' }, heading, count, renderSkeleton(deps))
  if (hits.length === 0) return el(deps, 'div', { className: 'dsd-page' }, heading, count, renderEmpty(deps, snapshot.query.trim() !== ''))
  const cards = hits.map(work => el(deps, 'div', { key: work.id }, workCard(deps, work)))
  return el(deps, 'div', { className: 'dsd-page' }, heading, count, el(deps, 'div', { className: 'dsd-grid', 'data-cols': '4' }, ...cards))
 }
}

