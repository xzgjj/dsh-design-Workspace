/**
 * Pure view rules for the subagent manager. No React or Host imports live
 * here, so the panel, the API and the tests share one definition of order.
 */

import type { SubagentView } from '../shared/contract.js'

/** Only the conversation page owns a composer; analysis pages stay read-only. */
export function showsComposer(view: 'chat' | 'trajectory' | 'stats'): boolean {
  return view === 'chat'
}

/** Running first, then diagnostics, then finished; stable by depth and name. */
export function sortSubagents(rows: readonly SubagentView[]): SubagentView[] {
  const rank = (row: SubagentView): number =>
    row.status === 'running' ? 0 : row.status === 'diagnostic' ? 1 : 2
  return [...rows].sort(
    (left, right) => rank(left) - rank(right) || left.depth - right.depth || left.name.localeCompare(right.name),
  )
}
