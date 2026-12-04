/**
 * 工位右侧停靠列（right dock）的纯逻辑与渲染（P26）。
 *
 * 停靠列不属于滚动内容：它挂在 `.dsd-station-columns` 的右列，正文在左列内部滚动。
 * 这样"对话往下走"时，展开按钮、列头、工作区面板都停在原位。
 *
 * 本文件只做三件事：状态与持久化、宽度换算、把内容拼成列；不认 HTTP，
 * 也不认批注——浏览器内容由 `browser/view.ts` 自己渲染。
 */

import type { ReactApi, Translate } from '../types.js'
import { DOCK_MAX_PX, DOCK_MIN_PX, WORKSPACE_MIN_PX, WORKSPACE_WIDTH_PX, clampWidth, defaultWidth } from '../browser/model.js'

/** 停靠列的两个标签；浏览器只在网页工位出现。 */
export const DOCK_TABS = ['workspace', 'browser'] as const
export type DockTab = (typeof DOCK_TABS)[number]

/** 停靠列状态；两个标签各有独立宽度，`0` 表示尚未测量、走 CSS 兜底。 */
export interface DockState {
  open: boolean
  tab: DockTab
  /** 浏览器列宽度（44% 兜底）。 */
  width: number
  /** 工作区列宽度（未测时按 238px 兜底），四个工位共用。 */
  workspaceWidth: number
}

/** localStorage 的最小面；测试注入，不依赖全局。 */
export interface DockStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** 每个工位一条偏好键，切工位不串页。 */
export function dockKey(station: string): string {
  return `des-design:dock:${station}`
}

/** 取本机存储；隐私模式/测试环境取不到时返回 null，不抛错。 */
export function browserStorage(): DockStorage | null {
  try {
    const store = (globalThis as { localStorage?: DockStorage }).localStorage
    return store === undefined ? null : store
  } catch {
    // 访问 localStorage 在隐私策略下可能直接抛 SecurityError；
    // 停靠列没有持久化也能用，这里降级为"不记偏好"是安全的。
    return null
  }
}

/** 默认状态：收起、工作区、宽度未测。 */
export function defaultDock(): DockState {
  return { open: false, tab: 'workspace', width: 0, workspaceWidth: 0 }
}

/** 宽松解析：字段缺失或非法一律回落默认，绝不把坏数据带进布局。 */
export function parseDock(raw: string | null, allowBrowser: boolean): DockState {
  const fallback = defaultDock()
  if (raw === null || raw.trim() === '') return fallback
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof DockState, unknown>>
    const tab: DockTab = value.tab === 'browser' && allowBrowser ? 'browser' : 'workspace'
    const widthRaw = value.width
    const width = typeof widthRaw === 'number' && Number.isFinite(widthRaw) && widthRaw > 0
      ? Math.min(DOCK_MAX_PX, Math.max(DOCK_MIN_PX, Math.round(widthRaw)))
      : 0
    const wsRaw = value.workspaceWidth
    const workspaceWidth = typeof wsRaw === 'number' && Number.isFinite(wsRaw) && wsRaw > 0
      ? Math.min(DOCK_MAX_PX, Math.max(WORKSPACE_MIN_PX, Math.round(wsRaw)))
      : 0
    // 可见性不持久化：停靠列每次进入工位都先收起，用户要展开时自己点右缘轨道。
    return { open: false, tab, width, workspaceWidth }
  } catch {
    // 存储被手工改坏时按"没有偏好"处理；重新写入会覆盖坏值，属于自愈路径。
    return fallback
  }
}

/** 读偏好；没有存储时返回默认。 */
export function readDock(storage: DockStorage | null, station: string, allowBrowser: boolean): DockState {
  if (storage === null) return defaultDock()
  return parseDock(storage.getItem(dockKey(station)), allowBrowser)
}

/** 写偏好；存储失败（配额/禁用）不影响本次会话。 */
export function writeDock(storage: DockStorage | null, station: string, state: DockState): void {
  if (storage === null) return
  try {
    storage.setItem(dockKey(station), JSON.stringify({
      tab: state.tab,
      width: state.width,
      workspaceWidth: state.workspaceWidth,
    }))
  } catch {
    // 写入失败只丢失"下次打开的位置"，不改当前布局；没有可恢复动作。
  }
}

/** 停靠列设置器：允许函数式更新，和 React 的 setState 一致。 */
export type DockSetter = (next: DockState | ((previous: DockState) => DockState)) => void

/**
 * 停靠列状态的 React 包装：初始化读偏好，变化写回。
 *
 * 传 React 而不是 import，是为了让组件测试能注入桩实现。
 */
export function useDock(React: ReactApi, station: string, allowBrowser: boolean): [DockState, DockSetter] {
  const [state, setState] = React.useState<DockState>(readDock(browserStorage(), station, allowBrowser))
  React.useEffect(() => {
    writeDock(browserStorage(), station, state)
  }, [state.open, state.tab, state.width, state.workspaceWidth])
  return [state, setState]
}

/** 当前标签的显式宽度；0 表示尚未测量，交给 CSS 兜底。 */
export function widthOfDock(dock: DockState): number {
  return dock.tab === 'browser' ? dock.width : dock.workspaceWidth
}

/** 只改当前标签的宽度：浏览器与工作区互不影响。 */
export function setWidthOf(dock: DockState, width: number): DockState {
  return dock.tab === 'browser' ? { ...dock, width } : { ...dock, workspaceWidth: width }
}

/** 当前标签的默认宽度：浏览器 44%，工作区固定 238px（下限 220）。 */
export function defaultWidthOf(dock: DockState, total: number): number {
  return dock.tab === 'browser'
    ? defaultWidth(total)
    : clampWidth(WORKSPACE_WIDTH_PX, total, WORKSPACE_MIN_PX)
}

/** 渲染宽度：工作区没测过时直接用 238px；浏览器仍交给 CSS 44% 兜底。 */
export function displayWidthOf(dock: DockState): number {
  if (dock.tab === 'browser') return dock.width
  return dock.workspaceWidth > 0 ? dock.workspaceWidth : WORKSPACE_WIDTH_PX
}

/** 打开某个标签；已经打开同一标签时不重复测量。 */
export function openDock(state: DockState, tab: DockTab): DockState {
  return { ...state, open: true, tab }
}

/** 收起；保留标签与宽度，下次打开回到原处。 */
export function closeDock(state: DockState): DockState {
  return { ...state, open: false }
}

/** 方向键调整宽度（px）：每次 16，按当前标签的下限夹紧后返回。 */
export function nudgeWidth(width: number, delta: number, total: number, min: number = DOCK_MIN_PX): number {
  return clampWidth((width === 0 ? defaultWidth(total) : width) + delta, total, min)
}

/** 拖拽开始的入参；只取本文件需要的两个字段，测试可直接造。 */
export interface ResizeStart {
  clientX: number
  preventDefault(): void
}

/** 拖拽依赖：停靠层节点、宽度出口与可注入的 window。 */
export interface ResizeDeps {
  body: HTMLElement | null
  onWidth: (width: number) => void
  /** 左列保底宽度；浏览器 320，工作区 220。 */
  min?: number
  win?: Window
}

/**
 * 绑定一次拖拽：按下后跟随鼠标直到松手。
 *
 * 宽度 = 停靠层右边界 − 鼠标 x；夹紧后通过 `onWidth` 交出。
 * 监听挂在 window 上，指针移出列也能继续拖；松手/卸载即解绑。
 */
export function beginDockResize(event: ResizeStart, deps: ResizeDeps): void {
  event.preventDefault()
  const win = deps.win ?? (globalThis as { window?: Window }).window
  const body = deps.body
  if (win === undefined || body === null) return
  const total = body.getBoundingClientRect().width
  const move = (next: MouseEvent): void => {
    deps.onWidth(clampWidth(total - next.clientX, total, deps.min))
  }
  const stop = (): void => {
    win.removeEventListener('mousemove', move)
    win.removeEventListener('mouseup', stop)
  }
  win.addEventListener('mousemove', move)
  win.addEventListener('mouseup', stop)
}

/** 列头：当前列名 + 收起；切换靠右缘轨道按钮，不在列头重复标签。 */
/**
 * 渲染停靠列。
 *
 * `panes` 传 `{ tab, content }[]`：非当前标签的 pane 仍然挂载但 `display:none`，
 * 避免切标签把批注草稿或 iframe 状态销毁。
 */
export function renderDock(context: {
  h: ReactApi['createElement']
  t: Translate
  active: DockTab
  /** 停靠列是否展开；收起时整列隐藏但内容保留（浏览器页/批注草稿不丢）。 */
  open?: boolean
  allowBrowser: boolean
  allowWorkspace: boolean
  width: number
  panes: Array<{ tab: DockTab; content: unknown }>
  /** 浏览器页签条；只在浏览器列出现，画在列名右侧。 */
  tabs?: unknown
  /** 默认显示收起按钮；网页工程态也保留，浏览器列可收起。 */
  allowClose?: boolean
  onClose: () => void
  onResizeStart: (event: ResizeStart) => void
  onNudge: (delta: number) => void
}): unknown {
  const { h, t } = context
  const head = h('header', { className: 'dsd-dock-head' },
    h('strong', { className: 'dsd-dock-title' }, t(context.active === 'browser' ? 'dock.browser' : 'dock.workspace')),
    context.tabs ?? null,
    context.allowClose === false ? null : h('button', {
      type: 'button',
      className: 'dsd-dock-close',
      title: t('dock.collapse'),
      'aria-label': t('dock.collapse'),
      onClick: context.onClose,
    }, '»'),
  )
  const panes = context.panes.map(pane => h('div', {
    key: pane.tab,
    className: 'dsd-dock-pane',
    'data-active': String(pane.tab === context.active),
  }, pane.content))
  const handle = h('div', {
    className: 'dsd-dock-handle',
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label': t('dock.resize'),
    tabIndex: 0,
    onMouseDown: (event: ResizeStart) => context.onResizeStart(event),
    onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      event.preventDefault?.()
      context.onNudge(event.key === 'ArrowLeft' ? 16 : -16)
    },
  })
  return h('aside', {
    className: 'dsd-dock',
    'data-open': String(context.open !== false),
    'aria-label': t('dock.title'),
    style: context.width > 0 ? { width: `${String(context.width)}px` } : undefined,
  }, head, h('div', { className: 'dsd-dock-panes' }, ...panes), handle)
}

/** 右缘固定轨道：工作区常驻，浏览器仅网页工位；展开时高亮当前标签。 */
export function renderDockRail(context: {
  h: ReactApi['createElement']
  t: Translate
  active?: DockTab | null
  allowBrowser: boolean
  allowWorkspace: boolean
  onOpen: (tab: DockTab) => void
}): unknown {
  const { h, t } = context
  const rows: unknown[] = []
  if (context.allowWorkspace) {
    rows.push(h('button', {
      type: 'button',
      key: 'workspace',
      className: 'dsd-dock-rail-btn',
      'data-active': String(context.active === 'workspace'),
      title: t('dock.workspace'),
      'aria-label': t('dock.workspace'),
      'aria-pressed': String(context.active === 'workspace'),
      onClick: () => context.onOpen('workspace'),
    }, h('span', { className: 'dsd-dock-rail-icon', 'aria-hidden': 'true' }, '▤'), h('span', { className: 'dsd-dock-rail-label' }, t('dock.workspace'))))
  }
  if (context.allowBrowser) {
    rows.push(h('button', {
      type: 'button',
      key: 'browser',
      className: 'dsd-dock-rail-btn',
      'data-active': String(context.active === 'browser'),
      title: t('dock.browser'),
      'aria-label': t('dock.browser'),
      'aria-pressed': String(context.active === 'browser'),
      onClick: () => context.onOpen('browser'),
    }, h('span', { className: 'dsd-dock-rail-icon', 'aria-hidden': 'true' }, '◧'), h('span', { className: 'dsd-dock-rail-label' }, t('dock.browser'))))
  }
  return h('div', { className: 'dsd-dock-rail', role: 'toolbar', 'aria-orientation': 'vertical' }, ...rows)
}

/** 停靠层可用宽度；量不到（测试桩/尚未挂载）时退化成 0，由 CSS 44% 兜底。 */
export function widthOf(body: HTMLElement | null): number {
  return body === null ? 0 : body.getBoundingClientRect().width
}

/** 最小宽度常量导出给布局门禁断言，避免测试抄字面量。 */
export const DOCK_MIN = DOCK_MIN_PX

