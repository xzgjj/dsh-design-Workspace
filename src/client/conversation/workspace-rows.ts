/**
 * 工作区面板的行级渲染（P31-C2）。
 *
 * 面板的交互是一条固定的三件套：`⋯` 菜单 → 重命名行 → 删除确认行，
 * 会话行与分组头各要一份。原先两套复制在同一个函数里，改一处最容易漏另一处；
 * 这里把"一套三件套 + 一行会话"收成可复用片段，面板本体只留状态与请求。
 */

import type { SessionSummary } from './session-model.js'
import { sessionMeta, UNGROUPED } from './session-model.js'
import type { SessionSearchHit } from './sessions.js'
import type { ReactApi, Translate } from '../types.js'

/** 管理动作的作用对象。 */
export type Target = { kind: 'session'; id: string } | { kind: 'workspace'; path: string }

/** 重命名中的行：目标是会话还是工作区，值来自输入框。 */
export interface EditState {
  target: Target
  value: string
}

/** 行的动作面：面板把状态与请求都收在这里，行本身不持有逻辑。 */
export interface RowActions {
  openSession: (id: string) => void
  createSession: (workspace?: string) => void
  togglePin: (item: SessionSummary) => void
  deleteSession: (id: string) => void
  removeWorkspace: (path: string) => void
  renameSession: () => void
  renameWorkspace: () => void
  openMenu: (target: Target) => void
  closeMenu: () => void
  openEdit: (target: Target, value: string) => void
  closeEdit: () => void
  updateEditValue: (value: string) => void
  openConfirm: (target: Target) => void
  closeConfirm: () => void
}

/** 一段渲染所需的全部外部输入。 */
export interface RowContext {
  React: ReactApi
  t: Translate
  activeId: string
  /** 正在切换过去的会话；非空时禁用其它行，避免连点。 */
  pendingId: string
  /** 正在跑回合或切会话：禁用打开与新建。 */
  busy: boolean
  menu: Target | null
  edit: EditState | null
  confirm: Target | null
  actions: RowActions
}

/** 目标的主键：会话取 id，工作区取路径。 */
function keyOf(target: Target): string {
  return target.kind === 'session' ? target.id : target.path
}

/** 判断某个目标是否就是当前展开/编辑/确认的那一个。 */
function isTarget(value: Target | null, kind: Target['kind'], key: string): boolean {
  return value !== null && value.kind === kind && keyOf(value) === key
}

function menuItem(ctx: RowContext, label: string, onClick: () => void, danger = false): unknown {
  return ctx.React.createElement(
    'button',
    {
      type: 'button',
      className: 'dsdc-ws-menu-item',
      ...(danger ? { 'data-danger': 'true' } : {}),
      onClick,
    },
    label,
  )
}

/**
 * 一套管理动作：菜单 + 重命名 + 删除确认。
 *
 * @param extraMenu - 会话行额外的菜单项（置顶/取消置顶），排在重命名之前。
 */
function manageBlock(
  ctx: RowContext,
  target: Target,
  name: string,
  onSave: () => void,
  extraMenu: unknown[] = [],
): unknown[] {
  const { React, t } = ctx
  const key = keyOf(target)
  return [
    isTarget(ctx.menu, target.kind, key)
      ? React.createElement(
          'div',
          { className: 'dsdc-ws-menu' },
          ...extraMenu,
          menuItem(ctx, t('chat.ws.rename'), () => ctx.actions.openEdit(target, name)),
          menuItem(ctx, t('chat.ws.remove'), () => ctx.actions.openConfirm(target), true),
        )
      : null,
    isTarget(ctx.edit?.target ?? null, target.kind, key)
      ? React.createElement(
          'div',
          { className: 'dsdc-ws-edit' },
          React.createElement('input', {
            className: 'dsdc-ws-search',
            value: ctx.edit?.value ?? '',
            'aria-label': t('chat.ws.rename'),
            onChange: (event: unknown) => ctx.actions.updateEditValue((event as { target: { value: string } }).target.value),
          }),
          menuItem(ctx, t('chat.ws.save'), onSave),
          menuItem(ctx, t('chat.ws.cancel'), () => ctx.actions.closeEdit()),
        )
      : null,
    isTarget(ctx.confirm, target.kind, key)
      ? React.createElement(
          'div',
          { className: 'dsdc-ws-confirm' },
          React.createElement('span', null, t('chat.ws.remove.confirm')),
          menuItem(ctx, t('chat.ws.remove.yes'), () => {
            ctx.actions.closeConfirm()
            if (target.kind === 'session') ctx.actions.deleteSession(target.id)
            else ctx.actions.removeWorkspace(target.path)
          }, true),
          menuItem(ctx, t('chat.ws.cancel'), () => ctx.actions.closeConfirm()),
        )
      : null,
  ]
}

/** 一行会话：标题 + 元信息，右侧 `⋯` 展开置顶/重命名/删除。 */
function sessionRow(ctx: RowContext, item: SessionSummary): unknown {
  const { React, t } = ctx
  const pending = ctx.pendingId === item.id
  return React.createElement(
    'div',
    { key: item.id, className: 'dsdc-ws-row', 'data-active': String(item.id === (ctx.pendingId || ctx.activeId)) },
    React.createElement(
      'button',
      {
        type: 'button',
        className: 'dsdc-ws-item',
        title: item.title,
        onClick: () => ctx.actions.openSession(item.id),
        disabled: ctx.busy || ctx.pendingId !== '',
      },
      React.createElement('span', { className: 'dsdc-ws-item-title' }, pending ? `⋯ ${item.title}` : item.title),
      React.createElement('span', { className: 'dsdc-ws-item-meta' }, sessionMeta(item)),
    ),
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-ws-icon',
      'aria-label': t('chat.ws.manage'),
      onClick: () => ctx.actions.openMenu({ kind: 'session', id: item.id }),
    }, '⋯'),
    ...manageBlock(
      ctx,
      { kind: 'session', id: item.id },
      item.title,
      ctx.actions.renameSession,
      [menuItem(ctx, item.pinned ? t('chat.ws.unpin') : t('chat.ws.pin'), () => ctx.actions.togglePin(item))],
    ),
  )
}

/** 一个工作区分组：分组头（含新建与管理）+ 会话列表。 */
function groupSection(ctx: RowContext, group: { workspace: string; name: string; items: SessionSummary[] }): unknown {
  const { React, t } = ctx
  return React.createElement(
    'section',
    { className: 'dsdc-ws-group', key: group.workspace },
    React.createElement(
      'div',
      { className: 'dsdc-ws-group-head' },
      React.createElement('span', { className: 'dsdc-ws-group-name', title: group.workspace }, `📁 ${group.name}`),
      React.createElement('span', { className: 'dsdc-ws-count' }, String(group.items.length)),
      React.createElement('button', {
        type: 'button',
        className: 'dsdc-ws-icon',
        title: t('chat.ws.group.new'),
        onClick: () => ctx.actions.createSession(group.workspace === UNGROUPED ? '' : group.workspace),
      }, '＋'),
      React.createElement('button', {
        type: 'button',
        className: 'dsdc-ws-icon',
        title: t('chat.ws.group.manage'),
        onClick: () => ctx.actions.openMenu({ kind: 'workspace', path: group.workspace }),
      }, '⋯'),
    ),
    ...manageBlock(ctx, { kind: 'workspace', path: group.workspace }, group.name, ctx.actions.renameWorkspace),
    group.items.length === 0
      ? React.createElement('p', { className: 'dsdc-side-empty' }, t('chat.ws.empty'))
      : React.createElement('div', { className: 'dsdc-ws-list' }, ...group.items.map(item => sessionRow(ctx, item))),
  )
}

/** 搜索结果：空结果给一句提示，否则每条命中一个可点行。 */
function hitsElement(ctx: RowContext, hits: SessionSearchHit[]): unknown {
  const { React, t } = ctx
  if (hits.length === 0) return React.createElement('p', { className: 'dsdc-side-empty' }, t('chat.ws.search.empty'))
  return React.createElement(
    'div',
    { className: 'dsdc-ws-hits' },
    ...hits.map(hit => React.createElement(
      'button',
      {
        key: `${hit.conversationId}-${hit.at}`,
        type: 'button',
        className: 'dsdc-ws-hit',
        onClick: () => ctx.actions.openSession(hit.conversationId),
      },
      React.createElement('span', { className: 'dsdc-ws-hit-title' }, hit.title),
      React.createElement('span', { className: 'dsdc-ws-hit-snippet' }, hit.snippet),
    )),
  )
}

/** 面板外框需要的数据：查询、搜索命中、分组与三个动作。 */
export interface PanelFrame {
  ctx: RowContext
  /** 工位停靠列里用满高样式，不再套浮层边框与阴影。 */
  embedded: boolean
  current: string
  /** 表头「新建」的禁用条件（面板自己的请求在飞）。 */
  busy: boolean
  query: string
  error: string
  hits: SessionSearchHit[] | null
  groups: { workspace: string; name: string; items: SessionSummary[] }[]
  loading: boolean
  onQuery: (value: string) => void
  onCreate: () => void
  onAddWorkspace: () => void
}

/** 面板外框：标题、当前工作区、新建、搜索、错误条、命中与分组。 */
export function panelElement(frame: PanelFrame): unknown {
  const { React, t } = frame.ctx
  return React.createElement(
    'aside',
    {
      className: frame.embedded ? 'dsdc-side dsdc-ws dsd-ws-embedded' : 'dsdc-side dsdc-ws',
      'aria-label': t('chat.ws.title'),
    },
    React.createElement(
      'div',
      { className: 'dsdc-side-head' },
      React.createElement('span', null, t('chat.ws.title')),
      React.createElement('button', {
        type: 'button',
        className: 'dsdc-ws-icon',
        title: t('chat.ws.add'),
        'aria-label': t('chat.ws.add'),
        onClick: frame.onAddWorkspace,
      }, '＋'),
    ),
    React.createElement(
      'p',
      { className: 'dsdc-ws-current' },
      `${t('chat.ws.current')}：${frame.current === '' ? t('chat.ws.ungrouped') : frame.current}`,
    ),
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-ws-new',
      disabled: frame.busy,
      onClick: frame.onCreate,
    }, `＋ ${t('chat.ws.new')}`),
    React.createElement('input', {
      className: 'dsdc-ws-search',
      value: frame.query,
      placeholder: t('chat.ws.search'),
      'aria-label': t('chat.ws.search'),
      onChange: (event: unknown) => frame.onQuery((event as { target: { value: string } }).target.value),
    }),
    frame.error === '' ? null : React.createElement('p', { className: 'dsdc-error' }, frame.error),
    frame.hits === null ? null : hitsElement(frame.ctx, frame.hits),
    frame.loading
      ? React.createElement('p', { className: 'dsdc-side-empty' }, t('chat.ws.loading'))
      : React.createElement(
          'div',
          { className: 'dsdc-ws-groups' },
          ...frame.groups.map(group => groupSection(frame.ctx, group)),
        ),
  )
}
