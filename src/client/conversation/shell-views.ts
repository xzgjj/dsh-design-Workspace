/**
 * 对话壳的渲染片段（P31-C）。
 *
 * 只做"给定数据出节点"：状态、副作用、请求都在 `shell.ts` 与 `shell-hooks.ts`。
 * 三段各自独立——欢迎态、页签头、消息流——任何一段要改版式都不必碰另外两段。
 */

import type { RunEventView, StatsView, TurnView } from '../../shared/chat-view.js'
import type { ReactApi, Translate } from '../types.js'
import type { LiveView } from './live.js'
import type { RenderDeps } from './render-turn.js'
import { renderLiveTurn, renderTurn } from './render-turn.js'
import { renderStats, renderTrace } from './stats-view.js'

/** 三个页签。 */
export type ShellTab = 'chat' | 'trace' | 'stats'

/** 欢迎态示例卡：点了就写进草稿。 */
const EXAMPLES = ['ppt', 'page', 'card', 'copy'] as const

function tabButton(React: ReactApi, t: Translate, id: ShellTab, active: ShellTab, onPick: (id: ShellTab) => void): unknown {
  return React.createElement(
    'button',
    { key: id, type: 'button', className: 'dsdc-tab', 'data-active': String(active === id), onClick: () => onPick(id) },
    t(`chat.tab.${id}`),
  )
}

/**
 * 欢迎态：横向大标题 + 居中输入器 + 示例卡。
 *
 * @param options - `onOpenPanel` 打开右侧工作区；`onPickExample` 把示例文案写进草稿。
 */
export function welcomeElement(options: {
  React: ReactApi
  t: Translate
  composer: unknown
  panelOpen: boolean
  onOpenPanel: () => void
  onPickExample: (id: string) => void
}): unknown {
  const { React, t } = options
  return React.createElement(
    React.Fragment,
    null,
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-ws-dock',
      'aria-expanded': String(options.panelOpen),
      onClick: options.onOpenPanel,
    }, t('chat.ws.title')),
    React.createElement(
      'div',
      { className: 'dsdc-welcome' },
      React.createElement('span', { className: 'dsdc-kicker' }, t('chat.hero.kicker')),
      React.createElement(
        'h1',
        { className: 'dsdc-hero-title', 'aria-label': t('chat.hero.title') },
        ...Array.from(t('chat.hero.title')).map((char, index) => React.createElement(
          'span',
          {
            key: `${char}-${index}`,
            className: 'dsdc-hero-char',
            'aria-hidden': 'true',
            style: { animationDelay: `${80 + index * 55}ms` },
          },
          char === ' ' ? '\u00A0' : char,
        )),
      ),
      options.composer,
      React.createElement(
        'div',
        { className: 'dsdc-examples' },
        ...EXAMPLES.map(id => React.createElement(
          'button',
          { key: id, type: 'button', className: 'dsdc-example', onClick: () => options.onPickExample(id) },
          t(`chat.example.${id}`),
        )),
      ),
    ),
  )
}

/** 页签头：三个页签 + 当前模型徽标 + 工作区开关。 */
export function chatHeadElement(options: {
  React: ReactApi
  t: Translate
  tab: ShellTab
  onTab: (id: ShellTab) => void
  modelLabel: string
  panelOpen: boolean
  onTogglePanel: () => void
}): unknown {
  const { React, t } = options
  return React.createElement(
    'div',
    { className: 'dsdc-head' },
    React.createElement('div', { className: 'dsdc-tabs' },
      tabButton(React, t, 'chat', options.tab, options.onTab),
      tabButton(React, t, 'trace', options.tab, options.onTab),
      tabButton(React, t, 'stats', options.tab, options.onTab)),
    React.createElement('span', { className: 'dsdc-model-badge', title: t('chat.model.badge') }, options.modelLabel),
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-side-toggle',
      'aria-expanded': String(options.panelOpen),
      onClick: options.onTogglePanel,
    }, t('chat.ws.title')),
  )
}

/** 消息流：历史回合 + 实时回合；没有内容时出空态提示。 */
export function threadElement(options: {
  deps: RenderDeps
  group: unknown
  turns: TurnView[]
  live: LiveView
  hint: string
}): unknown {
  const React = options.deps.React
  const live = options.live
  const hasLive = live.startedAt !== 0 || live.text !== '' || live.rows.length > 0
  return React.createElement(
    'div',
    { className: 'dsdc-thread' },
    options.turns.length === 0 && !hasLive
      ? React.createElement('p', { className: 'dsdc-empty' }, options.deps.t('chat.thread.empty'))
      : null,
    ...options.turns.map(turn => renderTurn(options.deps, options.group, turn)),
    hasLive ? renderLiveTurn(options.deps, options.group, live.rows, live.text, options.hint) : null,
  )
}

/** 过程/统计页的正文；对话页返回 `null`（正文由消息流承担）。 */
export function tabBodyElement(options: {
  deps: RenderDeps
  tab: ShellTab
  events: RunEventView[]
  stats: StatsView | null
  turnCount: number
  subagents: unknown
  onCancelSubagent: (id: string) => void
}): unknown {
  if (options.tab === 'trace') return renderTrace(options.deps, options.events)
  if (options.tab === 'stats') {
    return renderStats(options.deps, options.stats, options.turnCount, options.subagents as never, options.onCancelSubagent)
  }
  return null
}

/**
 * 对话态骨架：页签头 + 左侧问题导航 + 消息流 + 右侧工作区 + 沉底输入器。
 *
 * @param options - 各段已经渲染好的节点，这里只负责摆位置与滚动容器的接线。
 */
export function chatElement(options: {
  React: ReactApi
  head: unknown
  questionNav: unknown
  scrollRef: { current: HTMLElement | null }
  onScroll: (event: unknown) => void
  thread: unknown
  body: unknown
  panel: unknown
  composer: unknown
}): unknown {
  const React = options.React
  return React.createElement(
    React.Fragment,
    null,
    options.head,
    React.createElement(
      'div',
      { className: 'dsdc-body' },
      options.questionNav,
      React.createElement(
        'div',
        { className: 'dsdc-scroll', ref: options.scrollRef, onScroll: options.onScroll },
        options.thread,
        options.body,
      ),
      options.panel,
    ),
    options.composer,
  )
}
