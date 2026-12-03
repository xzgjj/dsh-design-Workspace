/**
 * Provider-neutral projection of one turn's run activity.
 *
 * The Host records the same rows it streams, so a reopened conversation can
 * replay the agent process exactly as it happened instead of falling back to a
 * bare final answer. The projection is pure: callers feed run events in order.
 */

import type { ContextItem, RunEvent, ToolTrace } from './contract.js'

/** Kinds of inline activity a turn can show. */
export type ActivityKind = 'context' | 'thinking' | 'tool'

/** Lifecycle of one inline row. */
export type ActivityState = 'running' | 'done' | 'failed'

/** One inline activity row, persisted with the assistant turn. */
export interface ActivityItem {
  id: string
  kind: ActivityKind
  /** Row label, e.g. `上下文注入`, `思考`, or the tool name. */
  label: string
  /** Row body; for tools this is the argument/result summary. */
  text: string
  /** Epoch milliseconds of the latest update. */
  at: number
  state: ActivityState
}

/** Maximum rows kept for one turn. */
export const ACTIVITY_LIMIT = 40

/** Maximum characters kept in one thinking row. */
export const THINKING_LIMIT = 2400

/**
 * Fold one run event into the activity list.
 *
 * Tool results update the row created by their call; reasoning deltas append
 * to the newest thinking row; context frames replace the previous context row
 * so a turn never shows two “上下文注入” lines.
 *
 * @param items - current rows.
 * @param event - SSE run frame.
 * @returns a new array; the input is never mutated.
 */
export function applyActivity(items: ActivityItem[], event: RunEvent): ActivityItem[] {
  switch (event.type) {
    case 'context':
      return bound([
        ...items.filter(item => item.kind !== 'context'),
        {
          id: 'context',
          kind: 'context',
          label: '上下文注入',
          text: event.items.map(item => item.label).join(' · '),
          at: event.at,
          state: 'done',
        },
      ])
    case 'thinking': {
      const id = `thinking-${event.turn}-${event.step}`
      const existing = items.find(item => item.kind === 'thinking' && item.id === id)
      if (existing !== undefined) {
        const merged = boundText(existing.text + event.text)
        return items.map(item => (item.id === id ? { ...item, text: merged, at: event.at, state: 'running' } : item))
      }
      return bound([
        ...items,
        { id, kind: 'thinking', label: '思考', text: boundText(event.text), at: event.at, state: 'running' },
      ])
    }
    case 'tool': {
      if (event.phase === 'call') {
        return bound([
          ...items,
          {
            id: `tool-${event.callId}`,
            kind: 'tool',
            label: event.name,
            text: event.arguments ?? '',
            at: event.at,
            state: 'running',
          },
        ])
      }
      const id = `tool-${event.callId}`
      const existing = items.find(item => item.id === id)
      const next: ActivityItem = {
        id,
        kind: 'tool',
        label: existing?.label ?? event.name,
        text: event.result === undefined || event.result === '' ? existing?.text ?? '' : event.result,
        at: event.at,
        state: event.ok === false ? 'failed' : 'done',
      }
      return existing === undefined ? bound([...items, next]) : items.map(item => (item.id === id ? next : item))
    }
    default:
      return items
  }
}

/** Mark the pending thinking row as finished when the turn settles. */
export function settleActivity(items: ActivityItem[]): ActivityItem[] {
  return items.map(item => (item.state === 'running' ? { ...item, state: 'done' } : item))
}

/** Build rows from a restored context and tool trace (history fallback). */
export function activityFromTurn(
  context: ContextItem[] | undefined,
  trace: ToolTrace[] | undefined,
  at = 0,
): ActivityItem[] {
  const rows: ActivityItem[] = []
  if (context !== undefined && context.length > 0) {
    rows.push({
      id: 'context',
      kind: 'context',
      label: '上下文注入',
      text: context.map(item => item.label).join(' · '),
      at,
      state: 'done',
    })
  }
  for (const tool of trace ?? []) {
    rows.push({
      id: `tool-${tool.callId}`,
      kind: 'tool',
      label: tool.name,
      text: tool.result === undefined || tool.result === '' ? tool.arguments : tool.result,
      at,
      state: tool.ok === false ? 'failed' : 'done',
    })
  }
  return rows
}

/** Build rows from a restored tool trace (no timing to draw). */
export function activityFromTrace(trace: ToolTrace[], at = 0): ActivityItem[] {
  return activityFromTurn(undefined, trace, at)
}

function bound(items: ActivityItem[]): ActivityItem[] {
  return items.length <= ACTIVITY_LIMIT ? items : items.slice(items.length - ACTIVITY_LIMIT)
}

function boundText(text: string): string {
  return text.length <= THINKING_LIMIT ? text : `${text.slice(0, THINKING_LIMIT)}…`
}
