/**
 * 工位侧「工作区」桥（P18）：把首页同一个工作区面板接到内联对话上。
 *
 * 这里只做三件事：管理开关、把选中的会话转成内联对话的受控输入、
 * 在生成中锁住切换。会话读写全部交给 `SessionsClient`，组件不认识 HTTP。
 */

import type { Translate, ReactApi } from '../types.js'
import type { InlineSessionView } from '../conversation/inline.js'
import { workspaceElement } from '../conversation/workspace.js'
import type { SessionHistory, SessionsClient } from '../conversation/sessions.js'
import type { ProjectKind } from '../../shared/contract.js'

/** 工位工作区桥的依赖；`sessions` 缺省时整个入口不出现。 */
export interface StationWorkspaceDeps {
 React: ReactApi
 t: Translate
 sessions?: SessionsClient
 /** 当前工位；缺省时从 store 的 page 推导。 */
 stationKey?: ProjectKind
 /** 只用来读当前 page；桥不持有业务状态。 */
 store?: { get(): { page: string } }
 /** 嵌在工位停靠列里：去掉浮层与关闭按钮，由列头负责收起（P26）。 */
 embedded?: boolean
}

/** 页面名就是工位名；首页与作品库不算工位。 */
function stationKeyOf(deps: StationWorkspaceDeps): ProjectKind | null {
 if (deps.stationKey !== undefined) return deps.stationKey
 const page = deps.store?.get().page
 return page === 'ppt' || page === 'page' || page === 'card' || page === 'text' ? page : null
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
 const [defaultWorkspace, setDefaultWorkspace] = React.useState('')
 const close = (): void => setOpen(false)
 const key = stationKeyOf(deps)

 React.useEffect(() => {
  if (deps.sessions === undefined || key === null) return undefined
  let alive = true
  void deps.sessions.stationWorkspace(key).then(path => {
   if (!alive) return
   setDefaultWorkspace(path)
   return deps.sessions?.addWorkspace(path).catch(() => undefined)
  }).catch(() => {
   if (alive) setDefaultWorkspace('')
  })
  return () => { alive = false }
 }, [deps.sessions, key])

 const applyHistory = (view: SessionHistory): void => {
  setSession({ id: view.conversationId, turns: view.turns })
  setActiveId(view.conversationId)
  close()
 }

 const sessions = deps.sessions
 const panelBase = {
  React,
  t: deps.t,
  activeId,
  busy: chatBusy,
  onOpen: (id: string) => sessions?.history(id).then(applyHistory) ?? Promise.resolve(),
  onCreated: applyHistory,
  onDeleted: (view: SessionHistory) => applyHistory(view),
  ...(defaultWorkspace === '' ? {} : { defaultWorkspace }),
 }
 const panel = sessions === undefined
  ? null
  : deps.embedded === true
   ? workspaceElement({ ...panelBase, sessions, embedded: true })
   : open
    ? React.createElement(
      'div',
      { className: 'dsd-ws-pop', role: 'dialog', 'aria-label': '工作区' },
      React.createElement(
       'div',
       { className: 'dsd-ws-pop-head' },
       React.createElement('strong', null, '工作区'),
       React.createElement('button', { type: 'button', className: 'dsd-ws-pop-close', 'aria-label': '关闭工作区', onClick: close }, '×'),
      ),
      workspaceElement({ ...panelBase, sessions }),
     )
    : null

 return {
  open,
  session,
  activeId,
  chatBusy,
  setChatBusy,
  toggle: () => setOpen(!open),
  close,
  panel,
 }
}
