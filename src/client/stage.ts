/**
 * 工位页（演示文稿 / 网页 / 图文卡片 / 文字）。
 *
 * 没有工程时交给开始页（stage-start），有工程时切到对应工作台；
 * 建工程、共用小件各自成模块，这里只保留分流与外壳。
 */

import { findPage, showsStationStart, type PageId } from './nav.js'
import { createPptWorkbench } from './ppt/workbench.js'
import { createStationWorkbench } from './station/view.js'
import type { PanelStore } from './store.js'
import { renderStart } from './stage-start.js'
import { el, type StageDeps } from './stage-shared.js'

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
