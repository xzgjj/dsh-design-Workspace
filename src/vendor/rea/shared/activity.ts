/**
 * Provider-neutral projection of one turn's run activity.
 *
 * The Host records the same rows it streams, so a reopened conversation can
 * replay the agent process exactly as it happened instead of falling back to a
 * bare final answer. The projection is pure: callers feed run events in order.
 */

import type { ActivityView, ContextItem, RunEvent, ToolTrace } from './contract.js'
import { legacyTextSummary, presentToolCall, toolInputPayload, toolPayload, toolRowText } from './tool-presentation.js'

/** Kinds of inline activity a turn can show. */
export type ActivityKind = ActivityView['kind']

/** Lifecycle of one inline row. */
export type ActivityState = ActivityView['state']

/**
 * One inline activity row, persisted with the assistant turn.
 *
 * The wire contract owns the shape ({@link ActivityView}); the projection
 * reuses it so a stored turn can never drift from what the page streamed.
 */
export type ActivityItem = ActivityView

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
    case 'context': {
      // One row per injected item, like the Harness context disclosure: the
      // reader must be able to tell the system prompt from the skill catalog.
      const rows: ActivityItem[] = event.items.map(item => ({
        id: `context-${item.id}`,
        kind: 'context',
        label: '上下文注入',
        text: item.detail === undefined || item.detail === '' ? item.label : `${item.label} · ${item.detail}`,
        at: event.at,
        state: 'done',
      }))
      return bound([...items.filter(item => item.kind !== 'context'), ...rows])
    }
    case 'thinking': {
      // A reasoning block is identified by its chunk index, like the Harness
      // assistant blocks: two same-step blocks are distinct Think rows, and the
      // row order stays the stream order.
      const id = `thinking-${event.turn}-${event.step}-${event.index ?? 0}`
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
    case 'turn':
      // A closed turn seals whatever row was still streaming, so the page never
      // leaves a half-open thinking/tool block after an aborted turn.
      return event.phase === 'end' ? settleActivity(items) : items
    case 'tool': {
      const id = `tool-${event.callId}`
      const existing = items.find(item => item.id === id)
      if (event.phase === 'call') {
        const presented = presentToolCall(event.name, event.arguments ?? '')
        return bound([
          ...items,
          {
            id,
            kind: 'tool',
            label: presented.label,
            text: presented.summary,
            name: event.name,
            detail: toolInputPayload(event.arguments ?? ''),
            at: event.at,
            state: 'running',
          },
        ])
      }
      const result = event.result ?? ''
      const ok = event.ok
      const next: ActivityItem = existing === undefined
        ? {
            id,
            kind: 'tool',
            label: presentToolCall(event.name, '').label,
            text: toolRowText('', result, ok),
            name: event.name,
            output: toolPayload(result),
            at: event.at,
            state: ok === false ? 'failed' : 'done',
          }
        : {
            ...existing,
            // The collapsed row keeps its argument summary; only a failure
            // replaces it with the error headline (Harness error-row rule).
            text: toolRowText(existing.text, result, ok),
            output: toolPayload(result),
            at: event.at,
            state: ok === false ? 'failed' : 'done',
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
    for (const item of context) {
      rows.push({
        id: `context-${item.id}`,
        kind: 'context',
        label: '上下文注入',
        text: item.detail === undefined || item.detail === '' ? item.label : `${item.label} · ${item.detail}`,
        at,
        state: 'done',
      })
    }
  }
  for (const tool of trace ?? []) {
    const args = tool.arguments ?? ''
    const presented = presentToolCall(tool.name, args)
    const result = tool.result ?? ''
    rows.push({
      id: `tool-${tool.callId}`,
      kind: 'tool',
      label: presented.label,
      text: toolRowText(presented.summary, result, tool.ok),
      name: tool.name,
      detail: toolInputPayload(args),
      output: toolPayload(result),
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

/**
 * Re-present a persisted turn whose tool rows predate the summary split.
 *
 * v8.1 rows stored the raw arguments/result in `text` and no `name`. Matching
 * the row back to its trace recovers the localized label, argument summary and
 * payloads; a row with no trace match is collapsed through
 * {@link legacyTextSummary} so a reopened conversation never paints raw JSON
 * where it promises a summary.
 *
 * @param items - rows read from storage.
 * @param trace - the same turn's tool trace, when present.
 * @returns rows safe to render; modern rows pass through untouched.
 */
export function upgradeActivity(items: ActivityItem[], trace: ToolTrace[] | undefined): ActivityItem[] {
  const byCall = new Map((trace ?? []).map(tool => [tool.callId, tool]))
  return items.map(item => {
    if (item.kind !== 'tool' || item.name !== undefined) return item
    const callId = item.id.startsWith('tool-') ? item.id.slice('tool-'.length) : ''
    const tool = byCall.get(callId)
    if (tool !== undefined) {
      const args = tool.arguments ?? ''
      const presented = presentToolCall(tool.name, args)
      return {
        ...item,
        label: presented.label,
        text: toolRowText(presented.summary, tool.result ?? '', tool.ok),
        name: tool.name,
        detail: toolInputPayload(args),
        output: toolPayload(tool.result ?? ''),
        state: tool.ok === false ? 'failed' : 'done',
      }
    }
    return {
      ...item,
      label: '工具调用',
      text: legacyTextSummary(item.text),
      detail: undefined,
      output: undefined,
    }
  })
}

function bound(items: ActivityItem[]): ActivityItem[] {
  return items.length <= ACTIVITY_LIMIT ? items : items.slice(items.length - ACTIVITY_LIMIT)
}

function boundText(text: string): string {
  return text.length <= THINKING_LIMIT ? text : `${text.slice(0, THINKING_LIMIT)}…`
}
