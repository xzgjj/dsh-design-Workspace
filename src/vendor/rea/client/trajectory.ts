/**
 * Trajectory model for the workbench's independent “轨迹” page.
 *
 * A round starts at a user message and ends before the next user message. Its
 * width on the time axis uses the assistant turn's recorded `stats.durationMs`;
 * turns persisted without stats still get a round and a minimal segment, so the
 * page never invents timing it does not have.
 *
 * This module is pure: it turns the durable transcript into rounds and totals
 * and leaves rendering to the component.
 */

import type { ContextItem, StoredTurn, ToolTrace } from '../shared/contract.js'
import type { ActivityItem } from '../shared/activity.js'

/** One completed (or in-flight) question/answer round. */
export interface TrajectoryRound {
  /** 1-based round number shown as `第 N 轮`. */
  index: number
  /** Epoch milliseconds of the user message. */
  at: number
  user: string
  /** Final answer; null while the answer is still streaming. */
  assistant: string | null
  /** Wall clock for this round, when the Host recorded stats. */
  durationMs: number | null
  /** Tool calls made while answering. */
  tools: ToolTrace[]
  /** Inputs the Host injected for this answer. */
  context: ContextItem[]
  /** Full process rows (thinking text included) for this round. */
  activity: ActivityItem[]
  /** Whether this round is still running. */
  live: boolean
  /** Share of the time axis, 2–100, filled in by {@link buildTrajectory}. */
  widthPct: number
}

/** Totals shown in the trajectory header. */
export interface TrajectoryView {
  rounds: TrajectoryRound[]
  /** Number of rounds. */
  turns: number
  /** Number of tool calls across all rounds. */
  calls: number
  /** Sub-calls (steps) reported by the newest stats snapshot. */
  steps: number
  /** Summed wall clock of rounds that recorded a duration. */
  durationMs: number
}

/** An empty trajectory, used before the first message. */
export const EMPTY_TRAJECTORY: TrajectoryView = { rounds: [], turns: 0, calls: 0, steps: 0, durationMs: 0 }

/**
 * Group stored turns into rounds and totals.
 *
 * @param turns - durable turns in chronological order.
 * @returns rounds plus header totals; never null.
 */
export function buildTrajectory(turns: StoredTurn[]): TrajectoryView {
  const rounds: TrajectoryRound[] = []
  let current: TrajectoryRound | null = null
  let steps = 0
  for (const turn of turns) {
    if (turn.role === 'user') {
      current = newRound(rounds.length + 1, turn.at, turn.text)
      rounds.push(current)
      continue
    }
    const round: TrajectoryRound = current ?? newRound(rounds.length + 1, turn.at, '')
    if (current === null) {
      current = round
      rounds.push(round)
    }
    round.assistant = turn.text
    if (turn.stats !== undefined) {
      round.durationMs = turn.stats.durationMs
      steps = Math.max(steps, turn.stats.steps)
    }
    if (turn.trace !== undefined) round.tools = turn.trace
    if (turn.context !== undefined) round.context = turn.context
    if (turn.activity !== undefined) round.activity = turn.activity
  }
  const calls = rounds.reduce((total, round) => total + round.tools.length, 0)
  const durationMs = rounds.reduce((total, round) => total + (round.durationMs ?? 0), 0)
  const sized = assignWidths(rounds)
  return { rounds: sized, turns: sized.length, calls, steps, durationMs }
}

/** Inputs for the in-flight round that has not been persisted yet. */
export interface LiveRoundInput {
  /** User message being answered. */
  user: string
  /** Epoch milliseconds when the turn started. */
  at: number
  /** Streaming answer so far. */
  text: string
  /** Elapsed time, when known. */
  durationMs: number | null
  /** Tool calls seen in this turn. */
  tools: ToolTrace[]
  /** Inputs injected for this turn. */
  context: ContextItem[]
  /** Process rows seen so far; carries the live thinking text. */
  activity?: ActivityItem[]
  /** Steps observed by the newest stats snapshot. */
  steps: number
}

/**
 * Append the in-flight round so the trajectory page moves while answering.
 *
 * The round shares the same width algorithm as stored rounds; a completely
 * empty snapshot (no question, no text, no tools) is ignored, while a pending
 * question already shows its card with an empty answer.
 *
 * @param view - trajectory built from stored turns.
 * @param live - current turn snapshot.
 * @returns a new view; the input view is not mutated.
 */
export function withLiveRound(view: TrajectoryView, live: LiveRoundInput): TrajectoryView {
  if (
    live.user.trim() === '' &&
    live.text.trim() === '' &&
    live.tools.length === 0 &&
    (live.activity?.length ?? 0) === 0
  ) {
    return view
  }
  const round: TrajectoryRound = {
    ...newRound(view.rounds.length + 1, live.at, live.user),
    assistant: live.text.trim() === '' ? null : live.text,
    durationMs: live.durationMs,
    tools: live.tools,
    context: live.context,
    activity: live.activity ?? [],
    live: true,
  }
  const rounds = assignWidths([...view.rounds, round])
  return {
    rounds,
    turns: rounds.length,
    calls: view.calls + live.tools.length,
    steps: Math.max(view.steps, live.steps),
    durationMs: view.durationMs + (live.durationMs ?? 0),
  }
}

/** Give every round its share of the time axis (known durations, then average). */
function assignWidths(rounds: TrajectoryRound[]): TrajectoryRound[] {
  const known = rounds.filter(round => round.durationMs !== null && round.durationMs > 0)
  const fallback =
    known.length === 0
      ? 1000
      : known.reduce((total, round) => total + (round.durationMs ?? 0), 0) / known.length
  const weight = (round: TrajectoryRound): number => round.durationMs ?? fallback
  const total = rounds.reduce((sum, round) => sum + weight(round), 0)
  return rounds.map(round => ({
    ...round,
    widthPct: total <= 0 ? 100 : Math.max(2, Math.min(100, (weight(round) / total) * 100)),
  }))
}

/** One empty round with its index and opening user message. */
function newRound(index: number, at: number, user: string): TrajectoryRound {
  return {
    index,
    at,
    user,
    assistant: null,
    durationMs: null,
    tools: [],
    context: [],
    activity: [],
    live: false,
    widthPct: 0,
  }
}

/** Localized words used when a round has no answer yet. */
export interface PreviewLabels {
  /** Shown while the answer is still streaming. */
  running: string
  /** Shown when the round ended without any text. */
  empty: string
}

/**
 * Answer preview for one trajectory row.
 *
 * @param round - round to preview.
 * @param labels - localized placeholders; the caller owns the wording.
 * @param limit - maximum characters before an ellipsis.
 * @returns a single line, never empty.
 */
export function roundPreview(round: TrajectoryRound, labels: PreviewLabels, limit = 96): string {
  const source = (round.assistant ?? '').replace(/\s+/g, ' ').trim()
  if (source === '') return round.live ? labels.running : labels.empty
  return source.length <= limit ? source : `${source.slice(0, limit)}…`
}
