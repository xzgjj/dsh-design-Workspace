/**
 * 首页右侧「工作区」面板：工作区分组 + 会话列表 + 会话/工作区管理。
 *
 * 复用 REA 工作区抽屉的模型（分组顺序、空草稿折叠、右键式管理），
 * 但只通过本插件的转发网关操作；不 import vendor 的 React 组件。
 *
 * 交互约定：
 * - 每行一个 `⋯`，展开后是"置顶 / 重命名 / 删除"，不做坐标弹层（窄屏也不跑偏）；
 * - 删除会话/工作区先出确认行，确认后才发请求；
 * - 搜索输入 320ms 防抖，空查询立即清空结果。
 *
 * 分层：本文件负责状态与请求（快照、搜索、编辑态、动作四组钩子各管一段），
 * 行与外框的渲染在 `workspace-rows.ts`。
 */

import { collapseDrafts, groupSessions } from './session-model.js'
import type { SessionHistory, SessionSearchHit, SessionsClient } from './sessions.js'
import type { Setter, ReactApi, Translate } from '../types.js'
import { panelElement, type EditState, type RowContext, type Target } from './workspace-rows.js'

/** 面板依赖。 */
export interface WorkspacePanelDeps {
  React: ReactApi
  t: Translate
  sessions: SessionsClient
  /** 当前打开的会话 id，用于高亮。 */
  activeId: string
  /** 正在跑回合或切会话时禁用切换/新建。 */
  busy: boolean
  /**
   * 打开会话；可以返回 Promise，面板会等它结束后解除"切换中"。
   * 抛错只影响面板错误条，不吞掉：调用方仍负责自己的对话状态。
   */
  onOpen: (id: string) => void | Promise<void>
  onCreated: (view: SessionHistory) => void
  onDeleted: (view: SessionHistory, removedId: string) => void
  /** 工位专属工作区；顶部「新建」默认落到这里。分组行内的＋仍可显式改选。 */
  defaultWorkspace?: string
  /** 工作区目录 → 展示名；网页工程用它把 `des-xxxx` 换成作品标题。 */
  labelOf?: (path: string) => string | undefined
  /** 只保留该工位相关的工作区；网页工位用它排除其它技能的通用对话。 */
  filterWorkspace?: (path: string) => boolean
  /** 嵌在工位停靠列里：用满高样式，不再套浮层边框与阴影（P26）。 */
  embedded?: boolean
}

/** 失败原因 → 一句用户能读的文案。 */
function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}

/** 会话快照：切会话或首次挂载时重读；错误只落在面板错误条。 */
function useSnapshot(deps: WorkspacePanelDeps): {
  snapshot: SessionHistory | null
  error: string
  setError: Setter<string>
  publish: (view: SessionHistory) => void
} {
  const React = deps.React
  const [snapshot, setSnapshot] = React.useState<SessionHistory | null>(null)
  const [error, setError] = React.useState('')
  const publish = (view: SessionHistory): void => {
    setSnapshot(view)
    setError('')
  }
  React.useEffect(() => {
    void deps.sessions.history().then(publish).catch(reason => {
      setError(messageOf(reason))
    })
  }, [deps.activeId])
  return { snapshot, error, setError, publish }
}

/** 搜索防抖：只有非空查询才发请求，320ms 内的输入合并成一次。 */
function useSearch(deps: WorkspacePanelDeps): { query: string; setQuery: Setter<string>; hits: SessionSearchHit[] | null } {
  const React = deps.React
  const [query, setQuery] = React.useState('')
  const [hits, setHits] = React.useState<SessionSearchHit[] | null>(null)
  React.useEffect(() => {
    if (query.trim() === '') {
      setHits(null)
      return undefined
    }
    let alive = true
    const timer = setTimeout(() => {
      void deps.sessions.search(query.trim()).then(list => {
        if (alive) setHits(list)
      }).catch(() => {
        // 搜索不可用只影响命中区：保留旧结果，用户继续打字会重试。
        if (alive) setHits([])
      })
    }, 320)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])
  return { query, setQuery, hits }
}

/** 行级编辑态：菜单、重命名输入、删除确认；三者互斥，打开一个就收起别的。 */
function useEdits(React: ReactApi) {
  const [menu, setMenu] = React.useState<Target | null>(null)
  const [edit, setEdit] = React.useState<EditState | null>(null)
  const [confirm, setConfirm] = React.useState<Target | null>(null)
  return {
    menu,
    edit,
    confirm,
    setEdit,
    openMenu: (target: Target): void => {
      setEdit(null)
      setConfirm(null)
      setMenu(target)
    },
    closeMenu: (): void => setMenu(null),
    openEdit: (target: Target, value: string): void => {
      setMenu(null)
      setConfirm(null)
      setEdit({ target, value })
    },
    closeEdit: (): void => setEdit(null),
    updateEditValue: (value: string): void => setEdit(previous => (previous === null ? null : { ...previous, value })),
    openConfirm: (target: Target): void => {
      setEdit(null)
      setMenu(null)
      setConfirm(target)
    },
    closeConfirm: (): void => setConfirm(null),
  }
}

/** 一次管理请求：同步锁防双击、忙碌态给按钮、结果写回快照。 */
function useGuard(React: ReactApi, io: { publish: (view: SessionHistory) => void; setError: Setter<string> }) {
  const [busy, setBusy] = React.useState(false)
  const lockRef = React.useRef(false)
  const guard = async (action: () => Promise<SessionHistory | void>, after?: (view: SessionHistory | void) => void): Promise<void> => {
    if (lockRef.current) return
    lockRef.current = true
    setBusy(true)
    try {
      const result = await action()
      if (result !== undefined) {
        io.publish(result)
        after?.(result)
      }
      io.setError('')
    } catch (reason) {
      io.setError(messageOf(reason))
    } finally {
      lockRef.current = false
      setBusy(false)
    }
  }
  return { busy, guard }
}

/** 打开会话：同步锁避免两帧内的双击，切换期间禁用其它行。 */
function useOpenSession(deps: WorkspacePanelDeps, io: { setError: Setter<string>; closeMenu: () => void }) {
  const React = deps.React
  const [pendingId, setPendingId] = React.useState('')
  const openingRef = React.useRef(false)
  const openSession = (id: string): void => {
    if (deps.busy || openingRef.current || id === deps.activeId) return
    openingRef.current = true
    io.closeMenu()
    setPendingId(id)
    void Promise.resolve(deps.onOpen(id)).catch(reason => {
      io.setError(messageOf(reason))
    }).finally(() => {
      openingRef.current = false
      setPendingId('')
    })
  }
  return { pendingId, openSession }
}

/** 会话级动作：新建、删除、重命名、置顶。 */
function useSessionActions(deps: WorkspacePanelDeps, io: {
  guard: (action: () => Promise<SessionHistory | void>, after?: (view: SessionHistory | void) => void) => Promise<void>
  edit: EditState | null
  setEdit: Setter<EditState | null>
}) {
  const createSession = (workspace?: string): void => {
    if (deps.busy) return
    void io.guard(() => deps.sessions.create(workspace ?? deps.defaultWorkspace), view => {
      if (view !== undefined) deps.onCreated(view)
    })
  }
  const deleteSession = (id: string): void => {
    void io.guard(() => deps.sessions.remove(id), view => {
      if (view !== undefined) deps.onDeleted(view, id)
    })
  }
  const togglePin = (item: { id: string; pinned: boolean }): void => {
    void io.guard(() => deps.sessions.patch(item.id, { pinned: !item.pinned }))
  }
  const renameSession = (): void => {
    if (io.edit === null || io.edit.target.kind !== 'session' || io.edit.value.trim() === '') return
    const id = io.edit.target.id
    const value = io.edit.value.trim()
    io.setEdit(null)
    void io.guard(() => deps.sessions.patch(id, { title: value }))
  }
  return { createSession, deleteSession, togglePin, renameSession }
}

/** 工作区级动作：新增目录、移除、重命名。 */
function useWorkspaceActions(deps: WorkspacePanelDeps, io: {
  guard: (action: () => Promise<SessionHistory | void>, after?: (view: SessionHistory | void) => void) => Promise<void>
  edit: EditState | null
  setEdit: Setter<EditState | null>
}) {
  const addWorkspace = (): void => {
    void (async () => {
      const path = await deps.sessions.pickFolder().catch(() => null)
      if (path === null) return
      await io.guard(() => deps.sessions.addWorkspace(path))
    })()
  }
  const removeWorkspace = (path: string): void => {
    void io.guard(() => deps.sessions.removeWorkspace(path), view => {
      if (view !== undefined) deps.onDeleted(view, '')
    })
  }
  const renameWorkspace = (): void => {
    if (io.edit === null || io.edit.target.kind !== 'workspace' || io.edit.value.trim() === '') return
    const path = io.edit.target.path
    const value = io.edit.value.trim()
    io.setEdit(null)
    void io.guard(() => deps.sessions.renameWorkspace(path, value))
  }
  return { addWorkspace, removeWorkspace, renameWorkspace }
}

/** 面板用到的分组视图：每一项的展示名已经替换成工程标题（若提供）。 */
function groupsOf(deps: WorkspacePanelDeps, snapshot: SessionHistory | null) {
  const rows = snapshot === null ? [] : collapseDrafts(snapshot.sessions, deps.activeId)
    .filter(item => deps.filterWorkspace?.(item.workspace) ?? true)
  const visibleWorkspaces = (snapshot?.workspaces ?? [])
    .filter(path => deps.filterWorkspace?.(path) ?? true)
  return groupSessions(rows, visibleWorkspaces).map(group => {
    const label = deps.labelOf?.(group.workspace)
    return label === undefined || label === '' ? group : { ...group, name: label }
  })
}

/**
 * 渲染工作区面板。
 *
 * @param deps - 会话客户端、当前会话与三个回调。
 */
export function renderWorkspace(deps: WorkspacePanelDeps): unknown {
  const React = deps.React
  const snapshot = useSnapshot(deps)
  const search = useSearch(deps)
  const edits = useEdits(React)
  const guard = useGuard(React, snapshot)
  const opener = useOpenSession(deps, { setError: snapshot.setError, closeMenu: edits.closeMenu })
  const sessionActions = useSessionActions(deps, { guard: guard.guard, edit: edits.edit, setEdit: edits.setEdit })
  const workspaceActions = useWorkspaceActions(deps, { guard: guard.guard, edit: edits.edit, setEdit: edits.setEdit })

  const ctx: RowContext = {
    React,
    t: deps.t,
    activeId: deps.activeId,
    pendingId: opener.pendingId,
    busy: deps.busy,
    menu: edits.menu,
    edit: edits.edit,
    confirm: edits.confirm,
    actions: {
      openSession: opener.openSession,
      createSession: sessionActions.createSession,
      togglePin: sessionActions.togglePin,
      deleteSession: sessionActions.deleteSession,
      removeWorkspace: workspaceActions.removeWorkspace,
      renameSession: sessionActions.renameSession,
      renameWorkspace: workspaceActions.renameWorkspace,
      openMenu: edits.openMenu,
      closeMenu: edits.closeMenu,
      openEdit: edits.openEdit,
      closeEdit: edits.closeEdit,
      updateEditValue: edits.updateEditValue,
      openConfirm: edits.openConfirm,
      closeConfirm: edits.closeConfirm,
    },
  }

  return panelElement({
    ctx,
    embedded: deps.embedded === true,
    current: snapshot.snapshot?.workspace ?? '',
    busy: deps.busy || guard.busy,
    query: search.query,
    error: snapshot.error,
    hits: search.hits,
    groups: groupsOf(deps, snapshot.snapshot),
    loading: snapshot.snapshot === null,
    onQuery: search.setQuery,
    onCreate: () => sessionActions.createSession(),
    onAddWorkspace: workspaceActions.addWorkspace,
  })
}

/**
 * 把面板作为组件挂到父级。
 *
 * 关键：不能直接 `renderWorkspace(deps)`。它内部有 useState/useEffect，
 * 直接调用会把 hooks 记到父组件上；面板一关一开，父级 hook 数量变化，
 * React 会报 "Rendered more/fewer hooks"，表现为点了没反应或白屏。
 */
export function workspaceElement(deps: WorkspacePanelDeps): unknown {
  return deps.React.createElement(renderWorkspace as never, deps as unknown as Record<string, unknown>)
}
