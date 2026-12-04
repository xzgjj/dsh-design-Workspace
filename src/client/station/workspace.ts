/**
 * 工位侧「工作区」桥（P18）：把首页同一个工作区面板接到内联对话上。
 *
 * 这里只做三件事：管理开关、把选中的会话转成内联对话的受控输入、
 * 在生成中锁住切换。会话读写全部交给 `SessionsClient`，组件不认识 HTTP。
 */

import type { Translate, ReactApi } from '../types.js'
import type { InlineSessionView } from '../conversation/inline-types.js'
import { workspaceElement } from '../conversation/workspace.js'
import type { SessionHistory, SessionsClient } from '../conversation/sessions.js'
import { rememberConversation } from '../conversation/registry.js'
import { projectIdOfWorkspace } from '../open-work.js'
import type { ProjectKind } from '../../shared/contract.js'

/** 工位工作区桥的依赖；`sessions` 缺省时整个入口不出现。 */
export interface StationWorkspaceDeps {
 React: ReactApi
 t: Translate
 sessions?: SessionsClient
 /** 当前工位；缺省时从 store 的 page 推导。 */
 stationKey?: ProjectKind
 /** 网页工程传项目目录：工作区与会话都落到该项目，而不是公共 page 目录。 */
 projectWorkspace?: string
 /** 只用来读当前 page 与作品标题；桥不持有业务状态。 */
 store?: { get(): { page: string; works?: ReadonlyArray<{ id: string; title: string }> } }
 /** 嵌在工位停靠列里：去掉浮层与关闭按钮，由列头负责收起（P26）。 */
 embedded?: boolean
 /** 网页工位切会话时同步切换所选作品；传 null 表示回到网页首页。 */
 onProject?: (id: string | null) => void
}

/** 工位工作区的当前状态与渲染结果。 */
export interface StationWorkspace {
 open: boolean
 session: InlineSessionView | null
 activeId: string
 chatBusy: boolean
 setChatBusy: (busy: boolean) => void
 toggle: () => void
 close: () => void
 panel: unknown
}

/** 页面名就是工位名；首页与作品库不算工位。 */
function stationKeyOf(deps: StationWorkspaceDeps): ProjectKind | null {
 if (deps.stationKey !== undefined) return deps.stationKey
 const page = deps.store?.get().page
 return page === 'ppt' || page === 'page' || page === 'card' || page === 'text' ? page : null
}

/** 工作区路径归一：统一分隔符并去掉末尾斜杠。 */
function normalizePath(path: string): string {
 return path.replaceAll('\\', '/').replace(/\/+$/u, '')
}

/** 首页公共目录（`.../workspaces/page`）不是作品，标题固定走文案。 */
function isPageWorkspace(path: string): boolean {
 return /\/workspaces\/page$/u.test(normalizePath(path))
}

/** 等待默认工作区落地：网页工程直接用项目目录，其余问客户端要工位目录。 */
function useDefaultWorkspace(deps: StationWorkspaceDeps, key: ProjectKind | null): string {
 const [defaultWorkspace, setDefaultWorkspace] = deps.React.useState('')
 deps.React.useEffect(() => {
  if (deps.sessions === undefined || key === null) return undefined
  let alive = true
  const project = deps.projectWorkspace ?? ''
  const prepare = project === '' ? deps.sessions.stationWorkspace(key) : Promise.resolve(project)
  void prepare.then(path => {
   if (!alive) return
   setDefaultWorkspace(path)
   return deps.sessions?.addWorkspace(path).catch(() => undefined)
  }).catch(() => {
   if (alive) setDefaultWorkspace('')
  })
  return () => { alive = false }
 }, [deps.sessions, key, deps.projectWorkspace])
 return defaultWorkspace
}

/** 路径 → 展示名；只有首页目录会回落到固定文案。 */
function labelOf(deps: StationWorkspaceDeps, path: string): string | undefined {
 if (isPageWorkspace(path)) return deps.t('nav.page')
 const projectId = projectIdOfWorkspace(normalizePath(path))
 if (projectId === null) return undefined
 return deps.store?.get().works?.find(work => work.id === projectId)?.title
}

/** 只有网页工位的列表需要隐藏非页面目录。 */
function pageOnly(path: string): boolean {
 return projectIdOfWorkspace(normalizePath(path)) !== null || isPageWorkspace(path)
}

/** 面板入参：按需附加标题映射、目录过滤与默认目录。 */
function panelPropsOf(deps: StationWorkspaceDeps, ctx: {
 base: { React: ReactApi; t: Translate; activeId: string; busy: boolean; onOpen: (id: string) => Promise<void>; onCreated: (view: SessionHistory) => void; onDeleted: (view: SessionHistory) => void }
 key: ProjectKind | null
 defaultWorkspace: string
}): Record<string, unknown> {
 return {
  ...ctx.base,
  ...(deps.store === undefined ? {} : { labelOf: (path: string) => labelOf(deps, path) }),
  ...(ctx.key === 'page' ? { filterWorkspace: pageOnly } : {}),
  ...(ctx.defaultWorkspace === '' ? {} : { defaultWorkspace: ctx.defaultWorkspace }),
 }
}

/** 浮层形态：带标题与关闭按钮；停靠列形态由列头收起。 */
function popoverPanel(deps: StationWorkspaceDeps, props: Record<string, unknown>, sessions: SessionsClient, close: () => void): unknown {
 const React = deps.React
 return React.createElement(
  'div',
  { className: 'dsd-ws-pop', role: 'dialog', 'aria-label': '工作区' },
  React.createElement(
   'div',
   { className: 'dsd-ws-pop-head' },
   React.createElement('strong', null, '工作区'),
   React.createElement('button', { type: 'button', className: 'dsd-ws-pop-close', 'aria-label': '关闭工作区', onClick: close }, '×'),
  ),
  workspaceElement({ ...props, sessions } as Parameters<typeof workspaceElement>[0]),
 )
}

/**
 * 在工位组件里使用工作区桥。
 *
 * @param deps - React、翻译与会话客户端。
 */
export function useStationWorkspace(deps: StationWorkspaceDeps): StationWorkspace {
 const React = deps.React
 const [open, setOpen] = React.useState(false)
 const [session, setSession] = React.useState<InlineSessionView | null>(null)
 const [activeId, setActiveId] = React.useState('')
 const [chatBusy, setChatBusy] = React.useState(false)
 const close = (): void => setOpen(false)
 const key = stationKeyOf(deps)
 const defaultWorkspace = useDefaultWorkspace(deps, key)
 const sessions = deps.sessions

 /** 会话回读后切到该会话：受控输入 + 记注册表 + 同步所选作品。 */
 const applyHistory = (view: SessionHistory): void => {
  setSession({ id: view.conversationId, turns: view.turns })
  setActiveId(view.conversationId)
  close()
  if (deps.onProject === undefined) return
  const projectId = projectIdOfWorkspace(view.workspace)
  rememberConversation(projectId === null ? 'page' : `page:${projectId}`, view.conversationId)
  deps.onProject(projectId)
 }

 const props = panelPropsOf(deps, {
  base: {
   React,
   t: deps.t,
   activeId,
   busy: chatBusy,
   onOpen: (id: string) => sessions?.history(id).then(applyHistory) ?? Promise.resolve(),
   onCreated: applyHistory,
   onDeleted: applyHistory,
  },
  key,
  defaultWorkspace,
 })
 const panel = sessions === undefined
  ? null
  : deps.embedded === true
   ? workspaceElement({ ...props, sessions, embedded: true } as Parameters<typeof workspaceElement>[0])
   : open ? popoverPanel(deps, props, sessions, close) : null

 return { open, session, activeId, chatBusy, setChatBusy, toggle: () => setOpen(!open), close, panel }
}
