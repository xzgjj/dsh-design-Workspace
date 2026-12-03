/**
 * 对话回合渲染：Markdown 正文 + 可折叠过程链。
 *
 * 只读 `TurnView`，不改状态；过程链用原生 `<details>`，无需额外 hooks。
 */

import type { ActivityView, TurnView } from '../../shared/chat-view.js'
import { countKinds, oneLine, thinkingHead, thinkingTail, toolLabel, turnActivity } from './activity.js'
import { parseInline, parseMarkdown } from './markdown.js'
import { clockOf, formatElapsed } from './format.js'
import type { ReactApi, Translate } from '../types.js'

/** 渲染所需的最小依赖。 */
export interface RenderDeps {
  React: ReactApi
  t: Translate
}

function renderInline(React: ReactApi, text: string): unknown[] {
  return parseInline(text).map((token, index) => {
    switch (token.type) {
      case 'strong':
        return React.createElement('strong', { key: index }, token.text)
      case 'em':
        return React.createElement('em', { key: index }, token.text)
      case 'code':
        return React.createElement('code', { key: index, className: 'dsdc-md-code' }, token.text)
      case 'link':
        return React.createElement('a', { key: index, href: token.href, target: '_blank', rel: 'noreferrer noopener' }, token.text)
      default:
        return token.text
    }
  })
}

/** 助手正文：块级 Markdown，不注入 HTML。 */
export function renderMarkdown(React: ReactApi, text: string): unknown {
  if (text === '') return null
  return React.createElement(
    'div',
    { className: 'dsdc-md' },
    ...parseMarkdown(text).map((block, index) => {
      const key = `md-${index}`
      switch (block.kind) {
        case 'heading':
          return React.createElement(`h${Math.min(block.level + 1, 4)}`, { key, className: 'dsdc-md-h' }, ...renderInline(React, block.text))
        case 'list':
          return React.createElement(
            block.ordered ? 'ol' : 'ul',
            { key, className: 'dsdc-md-list' },
            ...block.items.map((item, itemIndex) => React.createElement('li', { key: itemIndex }, ...renderInline(React, item))),
          )
        case 'quote':
          return React.createElement('blockquote', { key, className: 'dsdc-md-quote' }, ...renderInline(React, block.text))
        case 'code':
          return React.createElement('pre', { key, className: 'dsdc-md-pre' }, React.createElement('code', null, block.text))
        case 'rule':
          return React.createElement('hr', { key, className: 'dsdc-md-rule' })
        default:
          return React.createElement('p', { key, className: 'dsdc-md-p' }, ...renderInline(React, block.text))
      }
    }),
  )
}

function activityHint(t: Translate, items: ActivityView[], elapsedMs: number | null): string {
  const counts = countKinds(items)
  const parts = [`${items.length} ${t('chat.activity.rows')}`]
  if (counts.thinking > 0) parts.push(`${t('chat.activity.thinking')} ${counts.thinking}`)
  if (counts.tool > 0) parts.push(`${t('chat.activity.tools')} ${counts.tool}`)
  if (elapsedMs !== null) parts.push(formatElapsed(elapsedMs))
  return parts.join(' · ')
}

function renderActivityRow(deps: RenderDeps, item: ActivityView, running: boolean): unknown {
  const React = deps.React
  const summary = item.kind === 'thinking'
    ? (running || item.state === 'running' ? thinkingTail(item.text) : thinkingHead(item.text))
    : oneLine(item.text, 200)
  const expandable = item.kind === 'thinking'
    ? item.text !== ''
    : (item.detail !== undefined && item.detail !== '') || (item.output !== undefined && item.output !== '')
  const body = item.kind === 'thinking'
    ? [React.createElement('pre', { key: 'thought', className: 'dsdc-chain-body' }, item.text)]
    : [
        ...(item.detail === undefined || item.detail === ''
          ? []
          : [
              React.createElement('div', { key: 'in-label', className: 'dsdc-chain-section' }, deps.t('chat.activity.input')),
              React.createElement('pre', { key: 'in', className: 'dsdc-chain-body' }, item.detail),
            ]),
        ...(item.output === undefined || item.output === ''
          ? []
          : [
              React.createElement('div', { key: 'out-label', className: 'dsdc-chain-section' }, deps.t('chat.activity.output')),
              React.createElement('pre', {
                key: 'out',
                className: 'dsdc-chain-body',
                'data-error': item.state === 'failed' || undefined,
              }, item.output),
            ]),
      ]
  const label = item.kind === 'context'
    ? deps.t('chat.activity.context')
    : item.kind === 'thinking'
      ? deps.t('chat.activity.thinking')
      : toolLabel(item.name ?? item.label)
  return React.createElement(
    'details',
    { className: 'dsdc-chain-row', 'data-kind': item.kind, 'data-state': item.state, key: item.id },
    React.createElement(
      'summary',
      { className: 'dsdc-chain-head', title: item.name ?? summary },
      React.createElement('span', { className: 'dsdc-chain-chevron' }),
      React.createElement('span', { className: 'dsdc-chain-dot', 'aria-hidden': true }),
      React.createElement('span', { className: 'dsdc-chain-label' }, label),
      React.createElement('span', { className: 'dsdc-chain-text' }, summary),
    ),
    expandable ? React.createElement('div', { className: 'dsdc-chain-detail' }, ...body) : null,
  )
}

/**
 * 建过程链组件：默认"运行中展开、结束后收起"，状态在组件内部。
 *
 * @param deps - React 与翻译。
 */
export function createActivityGroup(deps: RenderDeps): unknown {
  const React = deps.React
  return function ActivityGroup(props: {
    items: ActivityView[]
    running: boolean
    elapsedMs: number | null
  }): unknown {
    const [open, setOpen] = React.useState(props.running)
    const wasRunning = React.useRef(props.running)
    React.useEffect(() => {
      if (props.running) setOpen(true)
      else if (wasRunning.current) setOpen(false)
      wasRunning.current = props.running
    }, [props.running])
    if (props.items.length === 0) return null
    return React.createElement(
      'div',
      { className: 'dsdc-chain', 'data-running': String(props.running) },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'dsdc-chain-group',
          'aria-expanded': String(open),
          onClick: () => setOpen(!open),
        },
        React.createElement('span', { className: 'dsdc-chain-chevron' }, open ? '▾' : '▸'),
        React.createElement('span', { className: 'dsdc-chain-title' }, deps.t(props.running ? 'chat.activity.title.run' : 'chat.activity.title.end')),
        React.createElement('span', { className: 'dsdc-chain-hint' }, activityHint(deps.t, props.items, props.elapsedMs)),
      ),
      open
        ? React.createElement('div', { className: 'dsdc-chain-rows' }, ...props.items.map(item => renderActivityRow(deps, item, props.running)))
        : null,
    )
  }
}

/**
 * 渲染一个回合。
 *
 * @param deps - React 与翻译。
 * @param group - `createActivityGroup` 建好的组件。
 * @param turn - 回合视图。
 */
export function renderTurn(deps: RenderDeps, group: unknown, turn: TurnView): unknown {
  const React = deps.React
  const isUser = turn.role === 'user'
  const items = isUser ? [] : turnActivity(turn)
  const running = !isUser && items.some(item => item.state === 'running')
  const elapsed = turn.stats === null ? null : turn.stats.durationMs
  return React.createElement(
    'div',
    { className: 'dsdc-turn', key: turn.id, 'data-role': turn.role },
    React.createElement(
      'div',
      { className: 'dsdc-turn-head' },
      React.createElement('span', { className: 'dsdc-turn-who' }, isUser ? deps.t('chat.role.user') : deps.t('chat.role.assistant')),
      turn.model === null ? null : React.createElement('span', { className: 'dsdc-turn-model' }, turn.model),
      React.createElement('span', { className: 'dsdc-turn-time' }, clockOf(turn.at)),
      turn.state === 'interrupted' ? React.createElement('span', { className: 'dsdc-turn-flag' }, deps.t('chat.turn.stopped')) : null,
      turn.state === 'error' ? React.createElement('span', { className: 'dsdc-turn-flag', 'data-error': 'true' }, deps.t('chat.turn.failed')) : null,
    ),
    items.length === 0 ? null : React.createElement(group, { items, running, elapsedMs: elapsed }),
    React.createElement(
      'div',
      { className: 'dsdc-turn-body', 'data-user': String(isUser) },
      isUser ? turn.text : renderMarkdown(React, turn.text),
    ),
    !isUser && turn.state === 'ok' && elapsed !== null && items.length > 0
      ? React.createElement('div', { className: 'dsdc-turn-foot' }, deps.t('chat.turn.finished', { duration: formatElapsed(elapsed) }))
      : null,
  )
}

/** 流式中的临时回合：实时过程链 + 正文 + 运行期单行提示。 */
export function renderLiveTurn(deps: RenderDeps, group: unknown, items: ActivityView[], text: string, hint = ''): unknown {
  const React = deps.React
  return React.createElement(
    'div',
    { className: 'dsdc-turn', 'data-role': 'assistant', 'data-live': 'true' },
    React.createElement('div', { className: 'dsdc-turn-head' },
      React.createElement('span', { className: 'dsdc-turn-who' }, deps.t('chat.role.assistant')),
      React.createElement('span', { className: 'dsdc-turn-caret' }, '▍'),
      hint === '' ? null : React.createElement('span', { className: 'dsdc-live-hint', role: 'status' }, hint)),
    items.length === 0 ? null : React.createElement(group, { items, running: true, elapsedMs: null }),
    text === '' ? null : React.createElement('div', { className: 'dsdc-turn-body' }, renderMarkdown(React, text)),
  )
}
