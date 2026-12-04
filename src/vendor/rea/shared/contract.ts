/**
 * Shared contract for the dsh-rea workbench.
 *
 * This module is pure: no Node, no React, no I/O. It is the single place that
 * names job kinds, states, error codes, and the shapes exchanged over
 * `/rea/api/*`. Keep `docs/CONTRACT.md` in sync when it changes.
 */

import type { FormatRow } from './formats.js'
import type { ProviderId, ProviderSource } from './providers.js'

/** Version of the HTTP/UI contract in `docs/CONTRACT.md` (v8, 2026-12-02). */
export const CONTRACT_VERSION = 8

/**
 * Delegation policy the REA agent prompt and the stats page share.
 *
 * The Harness itself accepts a numeric depth limit and a capacity setting; this
 * plugin asks its agent for depth 1 and at most three concurrent children so a
 * workbench run cannot fork an unbounded tree. The page displays both numbers
 * as policy, never as a claim about the Host's global subagent configuration.
 */
export const SUBAGENT_MAX_DEPTH = 1
export const SUBAGENT_MAX_PARALLEL = 3

/** Largest single file the page accepts through drag-and-drop (64 MiB). */
export const MAX_DROP_FILE_BYTES = 64 * 1024 * 1024

/** Analysis operations the workbench can start. `doctor` needs no target. */
export const JOB_KINDS = [
  'doctor',
  'analyze',
  'function',
  'decompile',
  'search',
  'instructions',
] as const

/** A job kind is one of {@link JOB_KINDS}. */
export type JobKind = (typeof JOB_KINDS)[number]

/** Lifecycle of one analysis job; terminal states never change. */
export const JOB_STATES = ['running', 'succeeded', 'failed', 'canceled'] as const

/** A job state is one of {@link JOB_STATES}. */
export type JobState = (typeof JOB_STATES)[number]

/** Request body accepted by `POST /rea/api/jobs`. */
export interface JobRequest {
  kind: JobKind
  /** Absolute target path; required for every kind except `doctor`. */
  target?: string
  /** Function name or address for `function` / `decompile` / `instructions`. */
  selector?: string
  /** Explicit REA provider id; omitted lets REA choose. */
  provider?: string
}

/** Normalized analysis output. */
export interface JobResult {
  provider?: string
  text: string
  truncated: boolean
  meta?: Record<string, unknown>
}

/** Error payload carried in HTTP responses and job records. */
export interface ReaErrorPayload {
  code: ReaErrorCode
  message: string
  details?: Record<string, unknown>
}

/** Everything a client may observe about one job. */
export interface JobView {
  id: string
  kind: JobKind
  /** Absolute target the job was accepted with; absent for `doctor`. */
  target?: string
  state: JobState
  createdAt: number
  startedAt?: number
  finishedAt?: number
  durationMs?: number
  exitCode?: number | null
  result?: JobResult
  error?: ReaErrorPayload
}

/** A file the workbench can analyze, resolved by the Host. */
export interface TargetInfo {
  path: string
  exists: boolean
  isDirectory?: boolean
  sizeBytes?: number
  kind: TargetKind
}

/** Coarse target classification used for hints and prompt templates. */
export type TargetKind =
  | 'binary'
  | 'apk'
  | 'dotnet'
  | 'javascript-bundle'
  | 'pcap'
  | 'unknown'

/** Startup checks the Host reports without spawning anything. */
export interface RuntimeInfo {
  nodePath: string
  nodeVersion?: string
  nodeCompatible: boolean
  reaScript: string
  reaInstalled: boolean
  reaVersion?: string
  reaSupported: boolean
  ghidraPath: string
  ghidraPresent: boolean
  ghidraVersion?: string
  javaPath: string
  javaPresent: boolean
  javaVersion?: string
}

/** MCP side effect observed through `mcpManager`. */
export interface McpInfo {
  serverName: string
  connected: boolean
  toolCount: number
  error?: string
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
  at?: number
}

/** One executable step the model proposes. */
export interface PlanOp {
  kind: JobKind
  target?: string
  selector?: string
  provider?: string
}

/** Compact view of the previous job handed back to the model. */
export interface JobResultSummary {
  kind: JobKind
  target?: string
  state: JobState
  text?: string
  durationMs?: number
}

/** Tool surface an agent turn may use; enforced in code, not by prompt text. */
export type CapabilityProfile = 'full' | 'safe-chat' | 'rea-readonly'

/** Every supported capability profile, in display order. */
export const CAPABILITY_PROFILES: readonly CapabilityProfile[] = ['full', 'safe-chat', 'rea-readonly']

export interface ChatRequest {
  message: string
  history?: ChatTurn[]
  lastResult?: JobResultSummary | null
  /** `annotate` turns a finished result into short notes instead of planning. */
  mode?: 'chat' | 'annotate'
  resultText?: string
  /** Conversation to append to; omitted means the Host's active one. */
  conversationId?: string
  /** Per-turn model override; omitted means the Host default selection. */
  model?: ModelChoice
  /** Tool surface for this turn; omitted means `full`. */
  profile?: CapabilityProfile
  /**
   * Budget when a lost session must be recreated from text. `turns` defaults to
   * 8 and `chars` to 600 per turn; both are clamped to a safe range.
   */
  replay?: { turns?: number; chars?: number }
}

/** Provider/model route chosen for one call or in the settings dialog. */
export interface ModelChoice {
  provider: string
  model: string
  /**
   * Reasoning effort for this route, e.g. `high` or `off`.
   *
   * Omitted means the plugin asks for the route's adverised default; the
   * Host never silently inherits another surface's `off` setting.
   */
  reasoningEffort?: string
}

/** One advertised model, including its selectable reasoning efforts. */
export interface ModelOptionView {
  id: string
  name: string
  reasoning?: {
    efforts: Array<{ id: string; name: string }>
    defaultEffort?: string
  }
}

/** One provider with its advertised models. */
export interface ModelProviderView {
  id: string
  name: string
  models: ModelOptionView[]
}

export interface ConversationPatch {
  id: string
  title?: string
  pinned?: boolean
  archived?: boolean
}

export interface WorkspacePatch {
  path: string
  name?: string
}

/** One full-text match inside a conversation. */
export interface ConversationSearchHit {
  conversationId: string
  title: string
  workspaceName: string
  role: 'user' | 'assistant'
  snippet: string
  at: number
}

export interface ModelCatalogView {
  current: ModelChoice | null
  providers: ModelProviderView[]
}

export interface ChatResponse {
  reply: string
  model?: string
  ops: PlanOp[]
  notes?: string[]
  /** Turns the Host appended to the durable conversation for this call. */
  turns?: StoredTurn[]
  /** Conversation the turns belong to. */
  conversationId?: string
  /** Cumulative agent accounting for this turn. */
  stats?: RunStats
  /** Tool calls made while answering this turn. */
  trace?: ToolTrace[]
  /** Inputs the Host injected for this turn, in display order. */
  context?: ContextItem[]
  /** Ordered agent process rows streamed for this turn. */
  activity?: ActivityView[]
}

/** One persisted agent-process row (context, reasoning, or tool call). */
export interface ActivityView {
  id: string
  kind: 'context' | 'thinking' | 'tool'
  label: string
  text: string
  at: number
  state: 'running' | 'done' | 'failed'
  /** Wire tool name, kept for icons and older-history fallback. */
  name?: string
  /** Raw arguments, shown only when the row is expanded (IN). */
  detail?: string
  /** Raw result, shown only when the row is expanded (OUT). */
  output?: string
}

/** One durable conversation turn owned by the Host. */
export interface StoredTurn {
  id: string
  role: 'user' | 'assistant'
  text: string
  at: number
  /**
   * How the turn ended. Omitted means a normally completed turn; `interrupted`
   * and `error` keep a partial answer visible after a reload.
   */
  state?: 'ok' | 'interrupted' | 'error'
  /** Machine reason (`aborted`/`timeout`/`error`/`blocked`/`interrupted`). */
  reason?: string
  model?: string
  ops?: PlanOp[]
  /** Job started from this turn, when the Host accepted one. */
  jobId?: string
  /** Cumulative agent accounting captured when the turn finished. */
  stats?: RunStats
  /** Tool calls captured for this answer. */
  trace?: ToolTrace[]
  /** Inputs the Host injected for this answer, kept for the trajectory page. */
  context?: ContextItem[]
  /** Ordered agent-process rows shown above the final answer. */
  activity?: ActivityView[]
  /** True when storage truncated oversized text/trace fields for this turn. */
  truncated?: boolean
}

/** One conversation in the workspace rail. */
export interface ConversationSummary {
  id: string
  title: string
  /** Folder the conversation is filed under; `未分组` when unknown. */
  workspace: string
  /** Display name of the folder (last path segment unless renamed). */
  workspaceName: string
  updatedAt: number
  turnCount: number
  pinned: boolean
  archived: boolean
}

/** Run accounting shown beside the transcript; counts are session-cumulative. */
export interface RunStats {
  /** Number of turns observed in this session. */
  turns: number
  /** Number of model/tool steps observed in this session. */
  steps: number
  /** Number of completed or attempted tool calls in this session. */
  toolCalls: number
  /** Fresh (non-cached) prompt tokens across the session. */
  inputTokens: number
  outputTokens: number
  /** Prompt tokens served from the provider cache. */
  cacheReadTokens: number
  /** Estimated context-window occupancy for the latest step, 0–100. */
  contextPercent: number | null
  /** Wall-clock duration of the turn that just finished. */
  durationMs: number
  /** Output tokens per second for the turn that just finished. */
  tokensPerSecond: number
}

/** One tool call rendered in the run rail. */
export interface ToolTrace {
  callId: string
  name: string
  arguments: string
  result?: string
  ok?: boolean
}

/**
 * One input the Host actually handed to the model before this turn.
 *
 * `label` is the human-readable name shown in the conversation's
 * “上下文注入” row; `detail` carries the concrete value when it is short
 * enough to show. Items are facts from the Host, never guesses.
 */
export interface ContextItem {
  id: string
  label: string
  detail?: string
}

/**
 * Live event sent on the chat SSE stream while an agent turn runs.
 *
 * Every frame carries `at` (epoch milliseconds) so the trajectory view can
 * lay turns out on a real time axis. `context` is emitted once per turn;
 * `thinking` carries reasoning deltas that are displayed but never merged
 * into the reply text.
 */
export type RunEvent =
  | { type: 'turn'; turn: number; phase: 'start' | 'end'; reason?: string; at: number }
  | { type: 'step'; turn: number; step: number; phase: 'start' | 'end'; at: number }
  | {
      type: 'tool'
      callId: string
      name: string
      phase: 'call' | 'result'
      arguments?: string
      result?: string
      ok?: boolean
      at: number
    }
  | { type: 'context'; items: ContextItem[]; at: number }
  | { type: 'thinking'; turn: number; step: number; text: string; index?: number; at: number }
  | { type: 'stats'; stats: RunStats; at: number }

/** `GET /rea/api/chat/history` payload. */
export interface ChatHistoryView {
  conversationId: string
  title: string
  workspace: string
  workspaceName: string
  /** Every workspace folder the rail should show, including empty ones. */
  workspaces: string[]
  turns: StoredTurn[]
  updatedAt: number
  pinned: boolean
  archived: boolean
  conversations: ConversationSummary[]
}

/** One child agent in the active Harness subagent tree. */
export interface SubagentView {
  /** Harness Session id; stable for the lifetime of the child. */
  id: string
  /** Slash-separated name from the root, or the Session id when unnamed. */
  name: string
  /** Creator-supplied label for the delegated task. */
  description?: string
  /** Live activity, dormant member, or an unreadable catalog branch. */
  status: 'running' | 'inactive' | 'diagnostic'
  /** Edge distance from the main agent; direct children are 1. */
  depth: number
  /** Why the branch could not be read; only for diagnostic rows. */
  reason?: 'corrupt' | 'unsupported' | 'unavailable'
  /** True when the child has its own descendants. */
  hasChildren: boolean
}

/** `GET /rea/api/subagents` payload. */
export interface SubagentListView {
  /** False when the Harness subagent service is not mounted. */
  supported: boolean
  subagents: SubagentView[]
  /** Delegation policy shown by the page; depth 0 forbids delegation. */
  maxDepth: number
  /** Delegation policy shown by the page; concurrent children per root. */
  maxParallel: number
  /** Why the service is unavailable, when `supported` is false. */
  reason?: string
}

/** `POST /rea/api/folder/pick` payload. */
export interface PickFolderView {
  /** Absolute folder selected in the operating-system dialog; null when canceled. */
  path: string | null
}

/** `POST /rea/api/files/import` payload: one dropped file written to the Host. */
export interface ImportedFileView {
  /** Absolute local path the agent can pass to REA or read with tools. */
  path: string
  /** Sanitized base name shown to the user. */
  name: string
  /** Decoded byte size. */
  bytes: number
}

/** One selectable root in the file picker (drive or desktop). */
export interface DriveEntry {
  name: string
  path: string
  kind: 'drive' | 'desktop'
}

/** `GET /rea/api/drives` payload. */
export interface DriveListView {
  drives: DriveEntry[]
  desktop: DriveEntry | null
}

/** One entry in a directory listing. */
export interface DirEntry {
  name: string
  path: string
  isDirectory: boolean
  sizeBytes?: number
}

/** `GET /rea/api/tree?dir=...` payload. */
export interface DirView {
  dir: string
  parent: string | null
  entries: DirEntry[]
  truncated: boolean
}

/** `GET /rea/api/status` payload. */
export interface StatusSnapshot {
  ok: boolean
  contractVersion: number
  adapters: {
    reaAdapterVersion: number
    supportedReaMajors: number[]
  }
  runtime: RuntimeInfo
  mcp: McpInfo
  jobs: {
    running: number
    limit: number
  }
}

/** One tool family in the shipped catalog. */
export interface CatalogFamily {
  id: string
  name: string
  summary: string
  tools: CatalogTool[]
}

/** One MCP tool row in the shipped catalog. */
export interface CatalogTool {
  name: string
  summary: string
}

/** One provider row in the catalog's capability panel. */
export interface CatalogProviderView {
  id: ProviderId
  envVariable: string
  value?: string
  source?: ProviderSource
  installed: boolean
}

/** What REA can open, and which engines are wired to open more. */
export interface CatalogCapabilities {
  formats: FormatRow[]
  providers: CatalogProviderView[]
}

/** `GET /rea/api/catalog` payload. */
export interface CatalogView {
  generatedFor: string
  families: CatalogFamily[]
  capabilities: CatalogCapabilities
}

/** Error codes shared by the Host, the CLI, and the workbench. */
export const ERROR_CODES = {
  INVALID_REQUEST: 'INVALID_REQUEST',
  INVALID_TARGET: 'INVALID_TARGET',
  TARGET_NOT_FOUND: 'TARGET_NOT_FOUND',
  TARGET_NOT_FILE: 'TARGET_NOT_FILE',
  REA_NOT_INSTALLED: 'REA_NOT_INSTALLED',
  NODE_INCOMPATIBLE: 'NODE_INCOMPATIBLE',
  ENGINE_MISSING: 'ENGINE_MISSING',
  JOB_NOT_FOUND: 'JOB_NOT_FOUND',
  JOB_LIMIT: 'JOB_LIMIT',
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  FORBIDDEN: 'FORBIDDEN',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  NO_MODEL: 'NO_MODEL',
  MODEL_ERROR: 'MODEL_ERROR',
  TIMEOUT: 'TIMEOUT',
  CANCELED: 'CANCELED',
  SPAWN_FAILED: 'SPAWN_FAILED',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  OUTPUT_TRUNCATED: 'OUTPUT_TRUNCATED',
  INTERNAL: 'INTERNAL',
} as const

/** A known error code. */
export type ReaErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

/** The single error type crossing module boundaries. */
export class ReaError extends Error {
  readonly code: ReaErrorCode
  readonly details?: Record<string, unknown>

  /**
   * @param code - stable machine-readable code.
   * @param message - human-readable message; safe to show in the page.
   * @param details - optional structured context (paths, exit codes).
   */
  constructor(code: ReaErrorCode, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ReaError'
    this.code = code
    this.details = details
  }

  /** Serialize for HTTP responses and job records. */
  toPayload(): ReaErrorPayload {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details }
  }
}

/** Whether `value` is a known job kind. */
export function isJobKind(value: unknown): value is JobKind {
  return typeof value === 'string' && (JOB_KINDS as readonly string[]).includes(value)
}

/** Whether `value` names a terminal job state. */
export function isTerminal(state: JobState): boolean {
  return state === 'succeeded' || state === 'failed' || state === 'canceled'
}

/**
 * Truncate text to a code-unit budget without splitting a surrogate pair.
 *
 * @param text - source text.
 * @param maxChars - maximum UTF-16 code units to keep.
 * @returns the kept text and whether anything was dropped.
 */
export function truncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false }
  let end = Math.max(0, maxChars)
  const code = text.charCodeAt(end - 1)
  if (end > 0 && code >= 0xd800 && code <= 0xdbff) end -= 1
  return { text: text.slice(0, end), truncated: true }
}

/**
 * Format a duration for the page.
 *
 * @param ms - elapsed milliseconds.
 * @returns a compact human string such as `820 ms` or `1.4 s`.
 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`
}

/**
 * Format a turn duration the way the harness footer shows it (`21分35秒`).
 *
 * Sub-second turns round up to `1秒` so a fast answer never reads `0秒`.
 *
 * @param ms - elapsed milliseconds.
 * @returns a Chinese duration such as `3秒`, `1分5秒` or `21分35秒`.
 */
export function formatElapsed(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const total = ms < 1000 ? 1 : Math.round(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  if (minutes === 0) return `${seconds}秒`
  return seconds === 0 ? `${minutes}分` : `${minutes}分${seconds}秒`
}
