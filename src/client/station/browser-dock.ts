/**
 * 工位停靠层的装配（P26）：把"工作区/浏览器"两个标签接成一份 hook。
 *
 * 从 `view.ts` 拆出来是为了让工作台组件只关心保存/生成/对话；
 * 这里负责：停靠状态、浏览器页面、缩放偏好、批注发送、拖拽宽度与右缘入口。
 *
 * 分层（P31-C5）：缩放偏好、页签集合、批注发送各自成小钩子/工厂，
 * 停靠节点与右缘入口是纯渲染函数，本文件只剩串联。
 */

import type { FetchLike, ReactApi, Translate } from '../types.js'
import type { ChatClient } from '../conversation/chat-client.js'
import type { InlineApi } from '../conversation/inline-types.js'
import type { OpenPreview } from '../deps.js'
import { clampWidth, defaultWidth, parseZoom, WORKSPACE_MIN_PX, WORKSPACE_WIDTH_PX, type BrowserRequest } from '../browser/model.js'
import { addTab, blankTab, closeTab, openTab, setManual, type BrowserTab } from '../browser/tabs.js'
import { renderBrowserTabs } from '../browser/tab-strip.js'
import { createBrowserView } from '../browser/view.js'
import { beginDockResize, closeDock, defaultWidthOf, displayWidthOf, openDock, renderDock, renderDockRail, setWidthOf, useDock, widthOf, type DockState, type DockTab } from './dock.js'

/** 装配依赖：会话客户端、发送面与可选的宿主页签通道。 */
export interface StationBrowserDeps {
 React: ReactApi
 t: Translate
 kind: 'page' | 'card' | 'text'
 fetchImpl: FetchLike
 chat?: ChatClient
 sessions?: { pickFolder(path: string): Promise<string | null> }
 openPreview?: OpenPreview
 /** 内联对话的发送面；批注直接写进当前工位会话。 */
 inlineApiRef: { current: InlineApi | null }
 /** 对话尚未挂载时暂存一条批注，onReady 后补发。 */
 pendingRef: { current: string }
 /** 打开工位内联对话（发送批注前若关着）。 */
 openChat: () => void
 /** 是否允许工作区列；网页首页为 true，已有工程的网页工位为 false。 */
 showWorkspace?: boolean
}

/**
 * 由工位依赖拼出停靠层入参。
 *
 * 开始页与三工位共用一份"可选依赖按有无附加"的写法，避免每处各写一遍展开。
 */
export function browserDockArgs(
 base: { React: ReactApi; t: Translate; fetchImpl: FetchLike; chat?: ChatClient; sessions?: StationBrowserDeps['sessions']; openPreview?: OpenPreview },
 args: {
  kind: StationBrowserDeps['kind']
  inlineApiRef: StationBrowserDeps['inlineApiRef']
  pendingRef: StationBrowserDeps['pendingRef']
  openChat: () => void
  showWorkspace?: boolean
 },
): StationBrowserDeps {
 return {
  React: base.React,
  t: base.t,
  fetchImpl: base.fetchImpl,
  ...(base.chat === undefined ? {} : { chat: base.chat }),
  ...(base.sessions === undefined ? {} : { sessions: base.sessions }),
  ...(base.openPreview === undefined ? {} : { openPreview: base.openPreview }),
  kind: args.kind,
  inlineApiRef: args.inlineApiRef,
  pendingRef: args.pendingRef,
  openChat: args.openChat,
  ...(args.showWorkspace === undefined ? {} : { showWorkspace: args.showWorkspace }),
 }
}

/** 停靠层交给工作台的渲染结果与动作。 */
export interface StationBrowser {
 dock: DockState
 bodyRef: { current: HTMLElement | null }
 dockNode: unknown
 rail: unknown
 /** 当前标签的渲染宽度（工作区未测时按 238px 兜底），供外层网格写 CSS 变量。 */
 width: number
 openPage: (request: BrowserRequest, options?: { autoOpen?: boolean }) => void
 toggleDock: (tab: DockTab) => void
}

/** 缩放偏好按工位存；读不到/坏值回落 100%。 */
function readZoomOf(kind: string): number {
 try {
  return parseZoom(globalThis.localStorage?.getItem(`des-design:zoom:${kind}`) ?? null)
 } catch {
  // 隐私策略下 localStorage 可能不可读；缩放回默认值即可，没有可恢复动作。
  return parseZoom(null)
 }
}

/** 写缩放偏好；写失败只影响下次打开，不改当前视图。 */
function writeZoomOf(kind: string, value: number): void {
 try {
  globalThis.localStorage?.setItem(`des-design:zoom:${kind}`, String(value))
 } catch {
  // 配额/禁用时静默降级为"本次会话有效"，不属于数据丢失。
 }
}

/** 缩放状态：改动即落盘，切工位互不影响。 */
function useZoom(React: ReactApi, kind: string): [number, (value: number) => void] {
 const [zoom, setZoom] = React.useState(readZoomOf(kind))
 React.useEffect(() => {
  writeZoomOf(kind, zoom)
 }, [zoom])
 return [zoom, setZoom]
}

/** 页签集合：开页、新开、关闭、切换与手输地址；开页同时负责把停靠列翻开。 */
function useTabs(React: ReactApi, onShow: () => void) {
 const idRef = React.useRef<number>(1)
 const nextId = (): string => `tab-${String(idRef.current++)}`
 const initialTab = React.useRef<BrowserTab | null>(null)
 if (initialTab.current === null) initialTab.current = blankTab('tab-0')
 const startTab = initialTab.current
 const [state, setState] = React.useState<{ tabs: BrowserTab[]; activeId: string }>({ tabs: [startTab], activeId: startTab.id })
 const [refreshToken, setRefreshToken] = React.useState<number>(0)
 const activeTab: BrowserTab = state.tabs.find(tab => tab.id === state.activeId) ?? state.tabs[0] ?? blankTab('tab-fallback')
 const bump = (): void => setRefreshToken(value => value + 1)

 const openPage = (request: BrowserRequest, options?: { autoOpen?: boolean }): void => {
  const id = nextId()
  setState(previous => openTab(previous.tabs, request, id))
  bump()
  // 只有首次打开工程才强制展开；用户手动收起后，模型改页只刷新页签，不再把列弹回来。
  if (options?.autoOpen !== false) onShow()
 }

 const newTab = (): void => {
  const id = nextId()
  setState(previous => addTab(previous.tabs, id))
  onShow()
 }

 const closeTabOf = (id: string): void => {
  const next = nextId()
  // 只有关当前页才需要重建 iframe；关后台页不打扰正在看的页面与批注草稿。
  if (id === state.activeId) bump()
  setState(previous => closeTab(previous.tabs, id, next, previous.activeId))
 }

 const pickTab = (id: string): void => {
  setState(previous => ({ ...previous, activeId: id }))
  bump()
  onShow()
 }

 const navigate = (manual: string): void => {
  setState(previous => ({ ...previous, tabs: setManual(previous.tabs, previous.activeId, manual) }))
 }

 return { tabs: state.tabs, activeId: state.activeId, activeTab, refreshToken, openPage, newTab, closeTabOf, pickTab, navigate }
}

/** 批注发送：优先写进已经挂载的内联会话；对话关着就先打开，挂载后补发。 */
function makeBriefSender(deps: StationBrowserDeps) {
 return (brief: string): Promise<{ ok: boolean; message: string }> => {
  const api = deps.inlineApiRef.current
  if (api !== null) {
   api.send(brief)
   return Promise.resolve({ ok: true, message: '' })
  }
  if (deps.chat === undefined) return Promise.resolve({ ok: false, message: deps.t('browser.send.noChat') })
  deps.pendingRef.current = brief
  deps.openChat()
  return Promise.resolve({ ok: true, message: '' })
 }
}

/** 停靠主体：工作区列 / 浏览器列二选一，宽度可拖。 */
function dockNodeOf(options: {
 deps: StationBrowserDeps
 dock: DockState
 allowBrowser: boolean
 allowWorkspace: boolean
 workspacePanel: unknown
 browserPane: unknown
 tabsNode: unknown
 bodyRef: { current: HTMLElement | null }
 setDock: (next: (previous: DockState) => DockState) => void
}): unknown {
 const { deps, dock, setDock, bodyRef } = options
 const panes = options.allowWorkspace
  ? [{ tab: 'workspace' as const, content: options.workspacePanel }, { tab: 'browser' as const, content: options.browserPane }]
  : [{ tab: 'browser' as const, content: options.browserPane }]
 return renderDock({
  h: deps.React.createElement,
  t: deps.t,
  active: dock.tab,
  open: dock.open,
  allowBrowser: options.allowBrowser,
  allowWorkspace: options.allowWorkspace,
  width: displayWidthOf(dock),
  panes,
  tabs: dock.tab === 'browser' ? options.tabsNode : undefined,
  allowClose: true,
  onClose: () => setDock(closeDock),
  onResizeStart: event => beginDockResize(event, {
   body: bodyRef.current,
   min: dock.tab === 'workspace' ? WORKSPACE_MIN_PX : undefined,
   onWidth: width => setDock(previous => setWidthOf(previous, width)),
  }),
  onNudge: delta => setDock(previous => {
   const min = previous.tab === 'workspace' ? WORKSPACE_MIN_PX : undefined
   const base = previous.tab === 'browser'
    ? (previous.width > 0 ? previous.width : defaultWidth(widthOf(bodyRef.current)))
    : (previous.workspaceWidth > 0 ? previous.workspaceWidth : WORKSPACE_WIDTH_PX)
   return setWidthOf(previous, clampWidth(base + delta, widthOf(bodyRef.current), min))
  }),
 })
}

/** 浏览器页签的渲染入参：请求、手输地址与缩放都由停靠层给。 */
function paneOf(options: {
 React: ReactApi
 component: unknown
 tabs: { activeTab: BrowserTab; activeId: string; refreshToken: number; navigate: (manual: string) => void }
 dock: DockState
 zoom: number
 setZoom: (value: number) => void
}): unknown {
 if (options.component === null) return null
 return options.React.createElement(options.component as never, {
  request: options.tabs.activeTab.request,
  manual: options.tabs.activeTab.manual,
  activeId: options.tabs.activeTab.id,
  visible: options.dock.open && options.dock.tab === 'browser',
  zoom: options.zoom,
  refreshToken: options.tabs.refreshToken,
  onZoom: options.setZoom,
  onNavigate: options.tabs.navigate,
 })
}

/** 右缘入口/关闭：同标签再点一次收起，新开时补默认宽度。 */
function makeToggleDock(setDock: (next: (previous: DockState) => DockState) => void, bodyRef: { current: HTMLElement | null }) {
 return (tab: DockTab): void => {
  const total = widthOf(bodyRef.current)
  setDock(previous => {
   if (previous.open && previous.tab === tab) return closeDock(previous)
   const next = openDock(previous, tab)
   const explicit = tab === 'browser' ? next.width : next.workspaceWidth
   return explicit > 0 ? next : setWidthOf(next, defaultWidthOf(next, total))
  })
 }
}

/**
 * 装配停靠层。
 *
 * @param deps - React、翻译、fetch、会话与发送面。
 * @param workspacePanel - 工作区面板元素；停靠列展开时嵌进 `workspace` 标签。
 */
export function useStationBrowser(deps: StationBrowserDeps, workspacePanel: unknown): StationBrowser {
 const React = deps.React
 const allowBrowser = deps.kind === 'page'
 const allowWorkspace = deps.showWorkspace === true && deps.sessions !== undefined
 const bodyRef = React.useRef<HTMLElement | null>(null)
 const [dock, setDock] = useDock(React, deps.kind, allowBrowser)
 const [zoom, setZoom] = useZoom(React, deps.kind)

 /** 翻开浏览器列：已经量过宽度就沿用，否则按当前可用宽度给默认值。 */
 const showBrowser = (): void => {
  setDock(previous => ({
   ...openDock(previous, 'browser'),
   width: previous.width > 0 ? previous.width : defaultWidth(widthOf(bodyRef.current)),
  }))
 }

 const tabs = useTabs(React, showBrowser)
 const browserRef = React.useRef<unknown>(null)
 if (allowBrowser && browserRef.current === null) {
  const openPreview = deps.openPreview
  browserRef.current = createBrowserView({
   React: deps.React,
   t: deps.t,
   fetchImpl: deps.fetchImpl,
   onSend: makeBriefSender(deps),
   ...(openPreview === undefined ? {} : {
    onOpenTab: (request: BrowserRequest) => {
     openPreview({ projectId: request.projectId, page: request.page, title: request.title, url: request.url, html: request.html })
    },
   }),
  })
 }

 const browserPane = paneOf({
  React,
  component: browserRef.current,
  tabs,
  dock,
  zoom,
  setZoom,
 })

 const tabsNode = allowBrowser
  ? renderBrowserTabs({
   h: React.createElement,
   t: deps.t,
   tabs: tabs.tabs,
   activeId: tabs.activeId,
   onPick: tabs.pickTab,
   onClose: tabs.closeTabOf,
   onNew: tabs.newTab,
  })
  : undefined

 const toggleDock = makeToggleDock(setDock, bodyRef)

 const dockNode = dockNodeOf({
  deps,
  dock,
  allowBrowser,
  allowWorkspace,
  workspacePanel,
  browserPane,
  tabsNode,
  bodyRef,
  setDock,
 })

 const rail = renderDockRail({
  h: React.createElement,
  t: deps.t,
  active: dock.open ? dock.tab : null,
  allowBrowser,
  allowWorkspace,
  onOpen: toggleDock,
 })

 return { dock, bodyRef, dockNode, rail, width: displayWidthOf(dock), openPage: tabs.openPage, toggleDock }
}
