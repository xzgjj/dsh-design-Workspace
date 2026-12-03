/**
 * 统计页与轨迹页：宿主 `stats`、子代理树、运行事件。
 *
 * 都是只读渲染；子代理不支持时显式说明，不假装为空。
 */

import type { RunEventView, StatsView } from '../../shared/chat-view.js'
import type { SubagentList, SubagentRow } from './subagents.js'
import { oneLine, thinkingHead, toolLabel, toolSummary } from './activity.js'
import { clockOf } from './format.js'
import type { ReactApi, Translate } from '../types.js'

interface ViewDeps {
  React: ReactApi
  t: Translate
}

/** 统计页：数字 + 子代理栏。 */
export function renderStats(
  deps: ViewDeps,
  stats: StatsView | null,
  turns: number,
  subagents: SubagentList | null,
  onCancelSubagent: (id: string) => void,
): unknown {
  const React = deps.React
  const rows: Array<[string, string]> = stats === null
    ? [[deps.t('chat.stat.turns'), String(turns)]]
    : [
        [deps.t('chat.stat.turns'), String(stats.turns)],
        [deps.t('chat.stat.steps'), String(stats.steps)],
        [deps.t('chat.stat.tools'), String(stats.toolCalls)],
        [deps.t('chat.stat.input'), String(stats.inputTokens)],
        [deps.t('chat.stat.output'), String(stats.outputTokens)],
        [deps.t('chat.stat.cache'), String(stats.cacheReadTokens)],
        [deps.t('chat.stat.context'), stats.contextPercent === null ? '—' : `${stats.contextPercent}%`],
        [deps.t('chat.stat.speed'), `${stats.tokensPerSecond.toFixed(1)} tok/s`],
        [deps.t('chat.stat.duration'), `${(stats.durationMs / 1000).toFixed(1)}s`],
      ]
  return React.createElement(
    'div',
    { className: 'dsdc-stats-wrap' },
    React.createElement(
      'div',
      { className: 'dsdc-stats' },
      ...rows.map(([label, value]) => React.createElement(
        'div',
        { className: 'dsdc-stat-row', key: label },
        React.createElement('span', { className: 'dsdc-stat-label' }, label),
        React.createElement('span', { className: 'dsdc-stat-value' }, value),
      )),
    ),
    renderSubagents(deps, subagents, onCancelSubagent),
  )
}

/** 子代理栏：支持则列树（缩进表示深度），每行可中止；不支持则显式说明。 */
function renderSubagents(deps: ViewDeps, view: SubagentList | null, onCancel: (id: string) => void): unknown {
  const React = deps.React
  if (view === null) return null
  const rows: SubagentRow[] = view.rows
  return React.createElement(
    'section',
    { className: 'dsdc-subagents' },
    React.createElement('div', { className: 'dsdc-side-head' }, deps.t('chat.subagent.title')),
    !view.supported
      ? React.createElement('p', { className: 'dsdc-side-empty' }, view.reason === null
          ? deps.t('chat.subagent.off')
          : deps.t('chat.subagent.error', { reason: view.reason }))
      : rows.length === 0
        ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.subagent.empty'))
        : React.createElement(
            'div',
            { className: 'dsdc-side-list' },
            ...rows.map(row => React.createElement(
              'div',
              { key: row.id, className: 'dsdc-subagent', style: { paddingLeft: `${(row.depth - 1) * 14}px` } },
              React.createElement('span', { className: 'dsdc-subagent-name' }, row.name),
              React.createElement('span', { className: 'dsdc-subagent-state', 'data-state': row.status }, deps.t(`chat.subagent.state.${row.status}`)),
              row.status === 'running'
                ? React.createElement('button', { type: 'button', className: 'dsdc-tool', onClick: () => onCancel(row.id) }, deps.t('chat.subagent.cancel'))
                : null,
            )),
          ),
    React.createElement('p', { className: 'dsdc-hint' }, deps.t('chat.subagent.policy', { depth: String(view.maxDepth), parallel: String(view.maxParallel) })),
  )
}

function traceLabel(deps: ViewDeps, event: RunEventView): { label: string; detail: string } {
  switch (event.type) {
    case 'turn':
      return { label: `${deps.t('chat.trace.turn')} ${event.turn}`, detail: event.phase }
    case 'step':
      return { label: `${deps.t('chat.trace.step')} ${event.turn}.${event.step}`, detail: event.phase }
    case 'tool':
      return { label: toolLabel(event.name), detail: event.phase === 'call' ? toolSummary(event.args) : oneLine(event.result ?? '', 200) }
    case 'context':
      return { label: deps.t('chat.trace.context'), detail: event.items.map(item => item.label).join(', ') }
    case 'thinking':
      return { label: deps.t('chat.trace.thinking'), detail: thinkingHead(event.text, 200) }
    case 'stats':
      return { label: deps.t('chat.trace.stats'), detail: `${event.stats.steps} / ${event.stats.toolCalls}` }
  }
}

/** 轨迹页：每条运行事件一行。 */
export function renderTrace(deps: ViewDeps, events: RunEventView[], empty = 'chat.trace.empty'): unknown {
  const React = deps.React
  if (events.length === 0) return React.createElement('p', { className: 'dsdc-empty' }, deps.t(empty))
  return React.createElement(
    'div',
    { className: 'dsdc-trace' },
    ...events.map((event, index) => {
      const parts = traceLabel(deps, event)
      return React.createElement(
        'div',
        { className: 'dsdc-trace-row', key: `trace-${index}`, 'data-type': event.type },
        React.createElement('span', { className: 'dsdc-trace-time' }, clockOf(event.at)),
        React.createElement('span', { className: 'dsdc-trace-label' }, parts.label),
        React.createElement('span', { className: 'dsdc-trace-detail' }, parts.detail),
      )
    }),
  )
}
