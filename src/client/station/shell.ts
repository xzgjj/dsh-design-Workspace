/**
 * 工位页壳（P26）：操作栏 + 左列（正文/对话）+ 右列（停靠列）+ 右缘入口。
 *
 * 只做纯渲染：状态、请求、保存与生成都在 `view.ts` 的 hooks 里。
 * 右列宽度通过 CSS 变量 `--dsd-dock-w` 交给网格，宽度值本身由 `dock.ts` 夹紧。
 */

import type { ReactApi, Translate } from '../types.js'
import { stationHint, stationTitle } from './content.js'

/** 三个内容工位共用的 kind；PPT 有独立工作台，不进本壳。 */
export type StationKind = 'page' | 'card' | 'text'

/** 工位操作栏的入口与状态。 */
export interface StationBarProps {
  React: ReactApi
  t: Translate
  kind: StationKind
  title: string
  revision: number
  notice: string
  busy: boolean
  chatOpen: boolean
  workspaceOpen: boolean
  canWorkspace: boolean
  canChat: boolean
  /** 网页工位对话优先，不放“作品库”返回入口。 */
  canBack: boolean
  /** 文字工位才出现的"存为作品"。 */
  canSaveAsWork: boolean
  onBack: () => void
  onToggleWorkspace: () => void
  onToggleChat: () => void
  onCheck: () => void
  onExport: () => void
  onSaveAsWork: () => void
}

/** 操作栏：作品库 + 标题 + 修订号 + 工作区/对话/检查/导出。 */
export function renderStationBar(props: StationBarProps): unknown {
  const h = props.React.createElement
  const title = props.title === '' ? stationTitle(props.kind) : props.title
  return h('div', { className: 'dsd-ppt-bar' },
    props.canBack ? h('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: props.onBack }, '作品库') : null,
    h('strong', { className: 'dsd-station-title', title }, title),
    h('span', { className: 'dsd-ppt-rev' }, `R${String(props.revision)}`),
    props.notice === '' ? null : h('span', { className: 'dsd-ppt-notice', role: 'status' }, props.notice),
    props.canWorkspace ? h('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${props.workspaceOpen ? ' is-active' : ''}`,
      'aria-expanded': String(props.workspaceOpen),
      onClick: props.onToggleWorkspace,
    }, props.t('dock.workspace')) : null,
    props.canChat ? h('button', {
      type: 'button',
      className: `dsd-btn dsd-btn-quiet${props.chatOpen ? ' is-active' : ''}`,
      'aria-pressed': String(props.chatOpen),
      onClick: props.onToggleChat,
    }, props.chatOpen ? '收起对话' : '对话') : null,
    h('button', { type: 'button', className: 'dsd-btn', disabled: props.busy, onClick: props.onCheck }, '检查'),
    h('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: props.busy, onClick: props.onExport }, '导出'),
    props.canSaveAsWork
      ? h('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: props.busy, onClick: props.onSaveAsWork }, '存为作品')
      : null,
  )
}

/** 整页结构：操作栏固定，正文与对话只滚左列，停靠列固定在右列。 */
export function renderStation(props: {
  React: ReactApi
  t: Translate
  kind: StationKind
  bar: unknown
  stage: unknown
  inline: unknown
  dialog: unknown
  dock: unknown
  rail: unknown
  chatOpen: boolean
  dockOpen: boolean
  dockWidth: number
  /** 停靠层节点引用：拖拽时用它量可用宽度。 */
  bodyRef?: { current: HTMLElement | null }
}): unknown {
  const h = props.React.createElement
  const style = props.dockWidth > 0 ? { '--dsd-dock-w': `${String(props.dockWidth)}px` } : undefined
  return h('div', {
    className: 'dsd-station',
    'data-kind': props.kind,
    'data-chat': String(props.chatOpen),
    'data-dock': String(props.dockOpen),
  },
  props.bar,
  h('div', { className: 'dsd-station-columns', style, ref: props.bodyRef },
    h('div', { className: 'dsd-station-stage' }, props.stage, props.inline),
    props.dock,
    props.rail,
  ),
  props.dialog,
  h('p', { className: 'dsd-station-hint' }, stationHint(props.kind)),
  )
}
