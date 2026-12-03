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

/** 工位工作区桥的依赖；`sessions` 缺省时整个入口不出现。 */
export interface StationWorkspaceDeps {
 React: ReactApi
 t: Translate
 sessions?: SessionsClient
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
 const close = (): void => setOpen(false)

 const applyHistory = (view: SessionHistory): void => {
  setSession({ id: view.conversationId, turns: view.turns })
  setActiveId(view.conversationId)
  close()
 }

 const panel = deps.sessions === undefined || !open
  ? null
  : React.createElement(
    'div',
    { className: 'dsd-ws-pop', role: 'dialog', 'aria-label': '工作区' },
    React.createElement(
     'div',
     { className: 'dsd-ws-pop-head' },
     React.createElement('strong', null, '工作区'),
     React.createElement('button', { type: 'button', className: 'dsd-ws-pop-close', 'aria-label': '关闭工作区', onClick: close }, '×'),
    ),
    workspaceElement({
     React,
     t: deps.t,
     sessions: deps.sessions,
     activeId,
     busy: chatBusy,
     onOpen: id => deps.sessions?.history(id).then(applyHistory) ?? Promise.resolve(),
     onCreated: applyHistory,
     onDeleted: (view: SessionHistory) => applyHistory(view),
    }),
   )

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
