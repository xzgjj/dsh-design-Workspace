/**
 * 工位页（演示文稿 / 网页 / 图文卡片 / 文字）：顶部标签切换说明面板。
 *
 * P0/P1 只交付入口与版式：画布区明确标注"即将开放"，不伪造模板或生成结果。
 */

import { findPage, type PageId } from './nav.js'
import type { PanelStore } from './store.js'
import type { ReactApi } from './types.js'
import type { Translate } from './types.js'

export interface StageDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
}

function el(deps: StageDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

function renderVisual(deps: StageDeps, page: PageId): unknown {
 const badge = el(deps, 'span', { className: 'dsd-badge-solid' }, deps.t('stage.badge'))
 const frame = el(deps, 'div', { className: 'dsd-stage-frame' }, el(deps, 'div', { className: 'dsd-stage-bar' }), el(deps, 'div', { className: 'dsd-stage-lines' }))
 return el(deps, 'div', { className: 'dsd-stage-visual', 'data-page': page }, frame, badge)
}

/**
 * 创建工位页组件。
 *
 * @param deps - React、翻译与状态仓。
 */
export function createStage(deps: StageDeps): unknown {
 return function Stage(): unknown {
  const snapshot = deps.store.get()
  const page = findPage(snapshot.page)
  if (page.group !== 'station') return null
  const tab = snapshot.tab[page.id]
  const tabDef = page.tabs.find(item => item.id === tab) ?? page.tabs[0]
  const head = el(
   deps,
   'div',
   { className: 'dsd-page-head' },
   el(deps, 'h1', { 'data-dsd-heading': '', tabIndex: -1 }, deps.t(page.labelKey)),
   el(deps, 'span', { className: 'dsd-badge-inline' }, deps.t('stage.badge')),
  )
  const body = el(deps, 'p', { className: 'dsd-stage-body' }, deps.t(`stage.body.${tabDef?.id ?? 'start'}`))
  const note = el(deps, 'p', { className: 'dsd-stage-note' }, deps.t('stage.note'))
  return el(deps, 'div', { className: 'dsd-page dsd-page-stage' }, head, renderVisual(deps, page.id), body, note)
 }
}

