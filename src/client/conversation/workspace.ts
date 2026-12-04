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
 */

import { collapseDrafts, groupSessions, sessionMeta, UNGROUPED, type SessionSummary } from './session-model.js'
import type { SessionHistory, SessionSearchHit, SessionsClient } from './sessions.js'
import type { ReactApi, Translate } from '../types.js'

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

type Target = { kind: 'session'; id: string } | { kind: 'workspace'; path: string }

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

function isTarget(value: Target | null, kind: Target['kind'], key: string): boolean {
  return value !== null && value.kind === kind && (value.kind === 'session' ? value.id : value.path) === key
}

/**
 * 渲染工作区面板。
 *
 * @param deps - 会话客户端、当前会话与三个回调。
 */
export function renderWorkspace(deps: WorkspacePanelDeps): unknown {
  const React = deps.React
  const [snapshot, setSnapshot] = React.useState<SessionHistory | null>(null)
  const [error, setError] = React.useState('')
  const [query, setQuery] = React.useState('')
  const [hits, setHits] = React.useState<SessionSearchHit[] | null>(null)
  const [menu, setMenu] = React.useState<Target | null>(null)
  const [edit, setEdit] = React.useState<{ target: Target; value: string } | null>(null)
  const [confirm, setConfirm] = React.useState<Target | null>(null)
  const [busyLocal, setBusyLocal] = React.useState(false)
  const [pendingId, setPendingId] = React.useState('')
  /** 同步防重入：两次点击发生在同一渲染帧时，pendingId 还来不及更新。 */
  const openingRef = React.useRef(false)
  /** 管理动作同样需要同步锁：新建/删除都不能被双击发出两次。 */
  const actionRef = React.useRef(false)

  const reload = (): void => {
    void deps.sessions.history().then(view => {
      setSnapshot(view)
      setError('')
    }).catch(reason => {
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }

  React.useEffect(() => {
    reload()
  }, [deps.activeId])

  // 搜索防抖：只有非空查询才发请求。
  React.useEffect(() => {
    if (query.trim() === '') {
      setHits(null)
      return
    }
    let alive = true
    const timer = setTimeout(() => {
      void deps.sessions.search(query.trim()).then(list => {
        if (alive) setHits(list)
      }).catch(() => {
        if (alive) setHits([])
      })
    }, 320)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  const guard = async (action: () => Promise<SessionHistory | void>, after?: (view: SessionHistory | void) => void): Promise<void> => {
    if (actionRef.current) return
    actionRef.current = true
    setBusyLocal(true)
    try {
      const result = await action()
      if (result !== undefined) {
        setSnapshot(result)
        after?.(result)
      }
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      actionRef.current = false
      setBusyLocal(false)
    }
  }

  const openSession = (id: string): void => {
    if (deps.busy || openingRef.current || id === deps.activeId) return
    openingRef.current = true
    setMenu(null)
    setPendingId(id)
    void Promise.resolve(deps.onOpen(id)).catch(reason => {
      setError(reason instanceof Error ? reason.message : String(reason))
    }).finally(() => {
      openingRef.current = false
      setPendingId('')
    })
  }

  const createSession = (workspace?: string): void => {
    if (deps.busy) return
    const target = workspace ?? deps.defaultWorkspace
    void guard(() => deps.sessions.create(target), view => {
      if (view !== undefined) deps.onCreated(view)
    })
  }

  const deleteSession = (id: string): void => {
    void guard(() => deps.sessions.remove(id), view => {
      if (view !== undefined) deps.onDeleted(view, id)
    })
  }

  const togglePin = (item: SessionSummary): void => {
    void guard(() => deps.sessions.patch(item.id, { pinned: !item.pinned }))
  }

  const renameSession = (): void => {
    if (edit === null || edit.target.kind !== 'session' || edit.value.trim() === '') return
    const id = edit.target.id
    const value = edit.value.trim()
    setEdit(null)
    void guard(() => deps.sessions.patch(id, { title: value }))
  }

  const renameWorkspace = (): void => {
    if (edit === null || edit.target.kind !== 'workspace' || edit.value.trim() === '') return
    const path = edit.target.path
    const value = edit.value.trim()
    setEdit(null)
    void guard(() => deps.sessions.renameWorkspace(path, value))
  }

  const addWorkspace = (): void => {
    void (async () => {
      const path = await deps.sessions.pickFolder().catch(() => null)
      if (path === null) return
      await guard(() => deps.sessions.addWorkspace(path))
    })()
  }

  const removeWorkspace = (path: string): void => {
    void guard(() => deps.sessions.removeWorkspace(path), view => {
      if (view !== undefined) deps.onDeleted(view, '')
    })
  }

  const rows = snapshot === null ? [] : collapseDrafts(snapshot.sessions, deps.activeId)
   .filter(item => deps.filterWorkspace?.(item.workspace) ?? true)
  const visibleWorkspaces = (snapshot?.workspaces ?? [])
   .filter(path => deps.filterWorkspace?.(path) ?? true)
  const groups = groupSessions(rows, visibleWorkspaces).map(group => {
   const label = deps.labelOf?.(group.workspace)
   return label === undefined || label === '' ? group : { ...group, name: label }
  })
  const current = snapshot?.workspace ?? ''

  return React.createElement(
    'aside',
    { className: deps.embedded === true ? 'dsdc-side dsdc-ws dsd-ws-embedded' : 'dsdc-side dsdc-ws', 'aria-label': deps.t('chat.ws.title') },
    React.createElement(
      'div',
      { className: 'dsdc-side-head' },
      React.createElement('span', null, deps.t('chat.ws.title')),
      React.createElement('button', { type: 'button', className: 'dsdc-ws-icon', title: deps.t('chat.ws.add'), 'aria-label': deps.t('chat.ws.add'), onClick: addWorkspace }, '＋'),
    ),
    React.createElement('p', { className: 'dsdc-ws-current' }, `${deps.t('chat.ws.current')}：${current === '' ? deps.t('chat.ws.ungrouped') : current}`),
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-ws-new',
      disabled: deps.busy || busyLocal,
      onClick: () => createSession(),
    }, `＋ ${deps.t('chat.ws.new')}`),
    React.createElement('input', {
      className: 'dsdc-ws-search',
      value: query,
      placeholder: deps.t('chat.ws.search'),
      'aria-label': deps.t('chat.ws.search'),
      onChange: (event: unknown) => setQuery((event as { target: { value: string } }).target.value),
    }),
    error === '' ? null : React.createElement('p', { className: 'dsdc-error' }, error),
    hits === null ? null : hits.length === 0
      ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.ws.search.empty'))
      : React.createElement('div', { className: 'dsdc-ws-hits' }, ...hits.map(hit => React.createElement(
          'button',
          { key: `${hit.conversationId}-${hit.at}`, type: 'button', className: 'dsdc-ws-hit', onClick: () => openSession(hit.conversationId) },
          React.createElement('span', { className: 'dsdc-ws-hit-title' }, hit.title),
          React.createElement('span', { className: 'dsdc-ws-hit-snippet' }, hit.snippet),
        ))),
    snapshot === null
      ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.ws.loading'))
      : React.createElement(
          'div',
          { className: 'dsdc-ws-groups' },
          ...groups.map(group => React.createElement(
            'section',
            { className: 'dsdc-ws-group', key: group.workspace },
            React.createElement(
              'div',
              { className: 'dsdc-ws-group-head' },
              React.createElement('span', { className: 'dsdc-ws-group-name', title: group.workspace }, `📁 ${group.name}`),
              React.createElement('span', { className: 'dsdc-ws-count' }, String(group.items.length)),
              React.createElement('button', { type: 'button', className: 'dsdc-ws-icon', title: deps.t('chat.ws.group.new'), onClick: () => createSession(group.workspace === UNGROUPED ? '' : group.workspace) }, '＋'),
              React.createElement('button', {
                type: 'button',
                className: 'dsdc-ws-icon',
                title: deps.t('chat.ws.group.manage'),
                onClick: () => setMenu({ kind: 'workspace', path: group.workspace }),
              }, '⋯'),
            ),
            isTarget(menu, 'workspace', group.workspace)
              ? React.createElement(
                  'div',
                  { className: 'dsdc-ws-menu' },
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setEdit({ target: { kind: 'workspace', path: group.workspace }, value: group.name }) }, deps.t('chat.ws.rename')),
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setConfirm({ kind: 'workspace', path: group.workspace }) }, deps.t('chat.ws.remove')),
                )
              : null,
            isTarget(edit?.target ?? null, 'workspace', group.workspace)
              ? React.createElement(
                  'div',
                  { className: 'dsdc-ws-edit' },
                  React.createElement('input', {
                    className: 'dsdc-ws-search',
                    value: edit?.value ?? '',
                    'aria-label': deps.t('chat.ws.rename'),
                    onChange: (event: unknown) => setEdit(previous => previous === null ? null : { ...previous, value: (event as { target: { value: string } }).target.value }),
                  }),
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: renameWorkspace }, deps.t('chat.ws.save')),
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setEdit(null) }, deps.t('chat.ws.cancel')),
                )
              : null,
            isTarget(confirm, 'workspace', group.workspace)
              ? React.createElement(
                  'div',
                  { className: 'dsdc-ws-confirm' },
                  React.createElement('span', null, deps.t('chat.ws.remove.confirm')),
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', 'data-danger': 'true', onClick: () => { setConfirm(null); removeWorkspace(group.workspace) } }, deps.t('chat.ws.remove.yes')),
                  React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setConfirm(null) }, deps.t('chat.ws.cancel')),
                )
              : null,
            group.items.length === 0
              ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.ws.empty'))
              : React.createElement('div', { className: 'dsdc-ws-list' }, ...group.items.map(item => React.createElement(
                  'div',
                  { key: item.id, className: 'dsdc-ws-row', 'data-active': String(item.id === (pendingId || deps.activeId)) },
                  React.createElement(
                    'button',
                    { type: 'button', className: 'dsdc-ws-item', title: item.title, onClick: () => openSession(item.id), disabled: deps.busy || pendingId !== '' },
                    React.createElement('span', { className: 'dsdc-ws-item-title' }, pendingId === item.id ? `⋯ ${item.title}` : item.title),
                    React.createElement('span', { className: 'dsdc-ws-item-meta' }, sessionMeta(item)),
                  ),
                  React.createElement('button', {
                    type: 'button',
                    className: 'dsdc-ws-icon',
                    'aria-label': deps.t('chat.ws.manage'),
                    onClick: () => setMenu({ kind: 'session', id: item.id }),
                  }, '⋯'),
                  isTarget(menu, 'session', item.id)
                    ? React.createElement(
                        'div',
                        { className: 'dsdc-ws-menu' },
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => togglePin(item) }, item.pinned ? deps.t('chat.ws.unpin') : deps.t('chat.ws.pin')),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setEdit({ target: { kind: 'session', id: item.id }, value: item.title }) }, deps.t('chat.ws.rename')),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', 'data-danger': 'true', onClick: () => setConfirm({ kind: 'session', id: item.id }) }, deps.t('chat.ws.remove')),
                      )
                    : null,
                  isTarget(edit?.target ?? null, 'session', item.id)
                    ? React.createElement(
                        'div',
                        { className: 'dsdc-ws-edit' },
                        React.createElement('input', {
                          className: 'dsdc-ws-search',
                          value: edit?.value ?? '',
                          'aria-label': deps.t('chat.ws.rename'),
                          onChange: (event: unknown) => setEdit(previous => previous === null ? null : { ...previous, value: (event as { target: { value: string } }).target.value }),
                        }),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: renameSession }, deps.t('chat.ws.save')),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setEdit(null) }, deps.t('chat.ws.cancel')),
                      )
                    : null,
                  isTarget(confirm, 'session', item.id)
                    ? React.createElement(
                        'div',
                        { className: 'dsdc-ws-confirm' },
                        React.createElement('span', null, deps.t('chat.ws.remove.confirm')),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', 'data-danger': 'true', onClick: () => { setConfirm(null); deleteSession(item.id) } }, deps.t('chat.ws.remove.yes')),
                        React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: () => setConfirm(null) }, deps.t('chat.ws.cancel')),
                      )
                    : null,
                ))),
          )),
        ),
  )
}
