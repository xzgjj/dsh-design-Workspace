/**
 * 工位停靠层的装配（P26）：把"工作区/浏览器"两个标签接成一份 hook。
 *
 * 从 `view.ts` 拆出来是为了让工作台组件只关心保存/生成/对话；
 * 这里负责：停靠状态、浏览器页面、缩放偏好、批注发送、拖拽宽度与右缘入口。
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
 const idRef = React.useRef<number>(1)
 const nextId = (): string => `tab-${String(idRef.current++)}`
 const initialTab = React.useRef<BrowserTab | null>(null)
 if (initialTab.current === null) initialTab.current = blankTab('tab-0')
 const startTab = initialTab.current
 const [tabState, setTabState] = React.useState<{ tabs: BrowserTab[]; activeId: string }>({ tabs: [startTab], activeId: startTab.id })
 const tabs = tabState.tabs
 const activeTab: BrowserTab = tabs.find(tab => tab.id === tabState.activeId) ?? tabs[0] ?? blankTab('tab-fallback')
 const [refreshToken, setRefreshToken] = React.useState<number>(0)
 const [zoom, setZoom] = React.useState<number>(readZoomOf(deps.kind))
 const [dock, setDock] = useDock(React, deps.kind, allowBrowser)
 const bodyRef = React.useRef<HTMLElement | null>(null)
 const browserRef = React.useRef<unknown>(null)

 React.useEffect(() => {
  writeZoomOf(deps.kind, zoom)
 }, [zoom])

 // 批注发送：优先写进已经挂载的内联会话；对话关着就先打开，挂载后补发。
 const sendBrief = (brief: string): Promise<{ ok: boolean; message: string }> => {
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

 if (allowBrowser && browserRef.current === null) {
  const openPreview = deps.openPreview
  browserRef.current = createBrowserView({
   React: deps.React,
   t: deps.t,
   fetchImpl: deps.fetchImpl,
   onSend: sendBrief,
   ...(openPreview === undefined ? {} : {
    onOpenTab: (request: BrowserRequest) => {
     openPreview({ projectId: request.projectId, page: request.page, title: request.title, url: request.url, html: request.html })
    },
   }),
  })
 }

 const openPage = (request: BrowserRequest, options?: { autoOpen?: boolean }): void => {
  const id = nextId()
  setTabState(previous => openTab(previous.tabs, request, id))
  setRefreshToken(value => value + 1)
  // 只有首次打开工程才强制展开；用户手动收起后，模型改页只刷新页签，不再把列弹回来。
  if (options?.autoOpen === false) return
  const total = widthOf(bodyRef.current)
  setDock(previous => ({
   ...openDock(previous, 'browser'),
   width: previous.width > 0 ? previous.width : defaultWidth(total),
  }))
 }

 const newTab = (): void => {
  const id = nextId()
  setTabState(previous => addTab(previous.tabs, id))
  const total = widthOf(bodyRef.current)
  setDock(previous => ({
   ...openDock(previous, 'browser'),
   width: previous.width > 0 ? previous.width : defaultWidth(total),
  }))
 }

 const closeTabOf = (id: string): void => {
  const next = nextId()
  setTabState(previous => closeTab(previous.tabs, id, next, previous.activeId))
  // 只有关当前页才需要重建 iframe；关后台页不打扰正在看的页面与批注草稿。
  if (id === tabState.activeId) setRefreshToken(value => value + 1)
 }

 const pickTab = (id: string): void => {
  setTabState(previous => ({ ...previous, activeId: id }))
  setRefreshToken(value => value + 1)
  setDock(previous => ({ ...openDock(previous, 'browser'), width: previous.width > 0 ? previous.width : defaultWidth(widthOf(bodyRef.current)) }))
 }

 const navigate = (manual: string): void => {
  setTabState(previous => ({ ...previous, tabs: setManual(previous.tabs, previous.activeId, manual) }))
 }

 const toggleDock = (tab: DockTab): void => {
  const total = widthOf(bodyRef.current)
  setDock(previous => {
   if (previous.open && previous.tab === tab) return closeDock(previous)
   const next = openDock(previous, tab)
   const explicit = tab === 'browser' ? next.width : next.workspaceWidth
   return explicit > 0 ? next : setWidthOf(next, defaultWidthOf(next, total))
  })
 }

 const browserPane = browserRef.current === null
  ? null
  : React.createElement(browserRef.current as never, {
    request: activeTab.request,
    manual: activeTab.manual,
    activeId: activeTab.id,
    visible: dock.open && dock.tab === 'browser',
    zoom,
    refreshToken,
    onZoom: setZoom,
    onNavigate: navigate,
   })

 const tabsNode = allowBrowser
  ? renderBrowserTabs({
     h: React.createElement,
     t: deps.t,
     tabs,
     activeId: activeTab.id,
     onPick: pickTab,
     onClose: closeTabOf,
     onNew: newTab,
    })
  : undefined

 const dockNode = renderDock({
   h: React.createElement,
   t: deps.t,
   active: dock.tab,
   open: dock.open,
   allowBrowser,
   allowWorkspace,
   width: displayWidthOf(dock),
   panes: allowWorkspace
    ? [
       { tab: 'workspace', content: workspacePanel },
       { tab: 'browser', content: browserPane },
      ]
    : [{ tab: 'browser', content: browserPane }],
   tabs: dock.tab === 'browser' ? tabsNode : undefined,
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

 const rail = renderDockRail({
  h: React.createElement,
  t: deps.t,
  active: dock.open ? dock.tab : null,
  allowBrowser,
  allowWorkspace,
  onOpen: toggleDock,
 })

 return { dock, bodyRef, dockNode, rail, width: displayWidthOf(dock), openPage, toggleDock }
}
