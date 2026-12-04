/**
 * `/rea/api/*` request handling, independent of the HTTP carrier.
 *
 * `handleApi` is a pure async function over a request description, which keeps
 * the routing, validation, and error mapping unit-testable. The Node adapter in
 * `src/host/index.ts` reads the socket, applies the browser-trust fence, writes
 * JSON responses, and pumps the SSE body returned for streamed chat turns.
 */

import {
  CONTRACT_VERSION,
  ERROR_CODES,
  ReaError,
  isJobKind,
  type CatalogView,
  type ChatHistoryView,
  type ChatRequest,
  type ChatResponse,
  type ConversationPatch,
  type ConversationSearchHit,
  type ChatTurn,
  type DirView,
  type DriveListView,
  type ImportedFileView,
  type JobRequest,
  type McpInfo,
  type ModelCatalogView,
  type RunEvent,
  type RunStats,
  type RuntimeInfo,
  type StatusSnapshot,
  type SubagentListView,
  type TargetInfo,
} from '../shared/contract.js'
import { REA_ADAPTER_VERSION, SUPPORTED_REA_MAJORS } from './rea-adapter.js'
import { prepareJob } from './analysis.js'
import { releaseAgent, TurnFailureError } from './agent.js'
import { isCapabilityProfile } from './capabilities.js'
import type { JobManager } from './jobs.js'
import type { AppendResult, TurnInput } from './history.js'
import { asAnswerBatch, pendingQuestions, respondQuestion } from './question-channel.js'

/** Carrier-neutral request. */
export interface ApiRequest {
  method: string
  url: string
  body?: unknown
  /** Aborted when the browser closes the connection mid-stream. */
  signal?: AbortSignal
}

/** Carrier-neutral response; `sse` carries pre-formatted Server-Sent Events. */
export interface ApiResponse {
  status: number
  body: unknown
  sse?: AsyncIterable<string>
}

/** Durable conversation surface the routes need. */
export interface HistoryLike {
  read(conversationId?: string): Promise<ChatHistoryView>
  create(workspace?: string): Promise<ChatHistoryView>
  addWorkspace(path: string): Promise<ChatHistoryView>
  append(inputs: TurnInput[], conversationId?: string): Promise<AppendResult>
  clear(conversationId?: string): Promise<ChatHistoryView>
  update(id: string, patch: Omit<ConversationPatch, 'id'>): Promise<ChatHistoryView>
  remove(id: string): Promise<ChatHistoryView>
  renameWorkspace(path: string, name: string): Promise<ChatHistoryView>
  removeWorkspace(path: string): Promise<ChatHistoryView>
  search(query: string): Promise<ConversationSearchHit[]>
}

/** Hooks the agent runner uses while a chat turn streams. */
export interface ChatHooks {
  onDelta: (text: string) => void
  onEvent?: (event: RunEvent) => void
  signal: AbortSignal
  /** Resolved conversation that owns the agent session. */
  conversationId?: string
  /** Absolute folder that should become the agent working directory. */
  workspace?: string
  /** Earlier turns, used only when a fresh agent has to replace a lost session. */
  priorTurns?: ChatTurn[]
  /** Counters from the last stored assistant turn, so totals survive a restart. */
  priorStats?: RunStats
}

/** Everything the routes read or mutate. */
export interface RouteDeps {
  runtime: (force?: boolean) => Promise<RuntimeInfo>
  mcp: () => Promise<McpInfo>
  jobs: Pick<JobManager, 'start' | 'get' | 'cancel' | 'list' | 'runningCount'>
  restart: () => Promise<void>
  catalog: () => CatalogView
  models: () => Promise<ModelCatalogView>
  targetInfo: (path: string) => Promise<TargetInfo>
  chat: (request: ChatRequest) => Promise<ChatResponse>
  chatStream: (request: ChatRequest, hooks: ChatHooks) => Promise<ChatResponse>
  /** Stops one in-flight agent turn without dropping the SSE connection. */
  cancelChat: (conversationId: string) => boolean
  history: HistoryLike
  listDir: (dir: string) => Promise<DirView>
  listDrives: () => Promise<DriveListView>
  /** Opens the operating-system folder dialog; null means the user canceled. */
  pickFolder: (defaultPath?: string) => Promise<string | null>
  /** Persists one dropped file and returns its absolute path. */
  importFile: (name: unknown, data: unknown) => Promise<ImportedFileView>
  /** Reads the active Harness subagent tree for one conversation. */
  subagents: (conversationId: string) => Promise<SubagentListView>
  /** Stops one child agent's current turn; never cancels the main agent. */
  cancelSubagent: (sessionId: string) => void
  maxJobs: number
}

const HTTP_STATUS: Record<string, number> = {
  INVALID_REQUEST: 400,
  INVALID_TARGET: 400,
  TARGET_NOT_FOUND: 404,
  TARGET_NOT_FILE: 400,
  REA_NOT_INSTALLED: 503,
  NODE_INCOMPATIBLE: 503,
  ENGINE_MISSING: 503,
  JOB_NOT_FOUND: 404,
  JOB_LIMIT: 429,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  FORBIDDEN: 403,
  PAYLOAD_TOO_LARGE: 413,
  NO_MODEL: 503,
  MODEL_ERROR: 502,
  TIMEOUT: 504,
  CANCELED: 409,
  SPAWN_FAILED: 502,
  PROVIDER_ERROR: 502,
  OUTPUT_TRUNCATED: 502,
  INTERNAL: 500,
}

function ok(data: unknown): ApiResponse {
  return { status: 200, body: { ok: true, data } }
}

function failure(error: unknown): ApiResponse {
  const payload = errorPayload(error)
  return { status: HTTP_STATUS[payload.code] ?? 500, body: { ok: false, error: payload } }
}

/** HTTP status for an error at any boundary, including the carrier fallback. */
export function statusForError(error: unknown): number {
  return HTTP_STATUS[errorPayload(error).code] ?? 500
}

function errorPayload(error: unknown): { code: string; message: string; details?: Record<string, unknown> } {
  if (error instanceof ReaError) return error.toPayload()
  return {
    code: ERROR_CODES.INTERNAL,
    message: error instanceof Error ? error.message : String(error),
  }
}

/**
 * Route one API call.
 *
 * @param request - method, URL and parsed JSON body.
 * @param deps - runtime accessors, conversation store, and the job manager.
 * @returns the response the adapter should write.
 */
export async function handleApi(request: ApiRequest, deps: RouteDeps): Promise<ApiResponse> {
  try {
    return await route(request, deps)
  } catch (error) {
    return failure(error)
  }
}

async function route(request: ApiRequest, deps: RouteDeps): Promise<ApiResponse> {
  const url = new URL(request.url, 'http://dsh-rea.invalid')
  const path = url.pathname.replace(/\/+$/, '')
  const method = request.method.toUpperCase()

  if (path === '/rea/api/status') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const force = url.searchParams.get('refresh') === '1'
    const [runtime, mcp] = await Promise.all([deps.runtime(force), deps.mcp()])
    const snapshot: StatusSnapshot = {
      ok: runtime.nodeCompatible && runtime.reaInstalled && runtime.reaSupported,
      contractVersion: CONTRACT_VERSION,
      adapters: {
        reaAdapterVersion: REA_ADAPTER_VERSION,
        supportedReaMajors: [...SUPPORTED_REA_MAJORS],
      },
      runtime,
      mcp,
      jobs: { running: deps.jobs.runningCount, limit: deps.maxJobs },
    }
    return ok(snapshot)
  }

  if (path === '/rea/api/restart') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    await deps.restart()
    return ok({ restarted: true })
  }

  if (path === '/rea/api/chat') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    return ok(await answerTurn(deps, parseChatRequest(request.body)))
  }

  if (path === '/rea/api/chat/cancel') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const body = asRecord(request.body)
    const conversationId = typeof body.conversationId === 'string' ? body.conversationId.trim() : ''
    if (conversationId === '') {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required')
    }
    return ok({ canceled: deps.cancelChat(conversationId) })
  }

  if (path === '/rea/api/chat/stream') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const chatRequest = parseChatRequest(request.body)
    const signal = request.signal ?? new AbortController().signal
    return { status: 200, body: { ok: true }, sse: streamTurn(deps, chatRequest, signal) }
  }

  if (path === '/rea/api/chat/history') {
    if (method === 'GET') {
      const id = url.searchParams.get('conversation') ?? undefined
      return ok(await deps.history.read(id))
    }
    if (method === 'POST') {
      const body = request.body
      const workspace =
        typeof body === 'object' && body !== null && !Array.isArray(body) &&
        typeof (body as Record<string, unknown>).workspace === 'string'
          ? String((body as Record<string, unknown>).workspace)
          : undefined
      return ok(await deps.history.create(workspace))
    }
    if (method === 'DELETE') {
      const id = url.searchParams.get('conversation') ?? undefined
      const view = await deps.history.clear(id)
      // Clearing the transcript must also drop the warm Harness session; the
      // handle otherwise keeps the deleted log alive until the Host restarts.
      await releaseAgent(view.conversationId)
      return ok(view)
    }
    throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
  }

  if (path === '/rea/api/chat/conversation') {
    if (method === 'PATCH') {
      const body = asRecord(request.body)
      const id = typeof body.id === 'string' ? body.id.trim() : ''
      if (id === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'id is required')
      const patch: Omit<ConversationPatch, 'id'> = {}
      if (typeof body.title === 'string') patch.title = body.title
      if (typeof body.pinned === 'boolean') patch.pinned = body.pinned
      if (typeof body.archived === 'boolean') patch.archived = body.archived
      if (Object.keys(patch).length === 0) {
        // A mistyped body used to return 200 while still bumping updatedAt and
        // switching the active conversation; reject it before any side effect.
        throw new ReaError(
          ERROR_CODES.INVALID_REQUEST,
          'title, pinned or archived must have the right type',
        )
      }
      return ok(await deps.history.update(id, patch))
    }
    if (method === 'DELETE') {
      const id = (url.searchParams.get('id') ?? '').trim()
      if (id === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'id is required')
      const view = await deps.history.remove(id)
      await releaseAgent(id)
      return ok(view)
    }
    throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
  }

  if (path === '/rea/api/chat/workspace') {
    if (method === 'POST') {
      const body = asRecord(request.body)
      const workspacePath = typeof body.path === 'string' ? body.path.trim() : ''
      if (workspacePath === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'path is required')
      return ok(await deps.history.addWorkspace(workspacePath))
    }
    if (method === 'PATCH') {
      const body = asRecord(request.body)
      const workspacePath = typeof body.path === 'string' ? body.path.trim() : ''
      const name = typeof body.name === 'string' ? body.name : ''
      if (workspacePath === '' || name.trim() === '') {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'path and name are required')
      }
      return ok(await deps.history.renameWorkspace(workspacePath, name))
    }
    if (method === 'DELETE') {
      const workspacePath = url.searchParams.get('path')
      if (workspacePath === null || workspacePath.trim() === '') {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'path is required')
      }
      const key = workspacePath.trim()
      // Resolve the members before the delete so their warm handles can close.
      const before = await deps.history.read()
      const removed = before.conversations
        .filter(item => item.workspace === key)
        .map(item => item.id)
      const view = await deps.history.removeWorkspace(key)
      await Promise.allSettled(removed.map(id => releaseAgent(id)))
      return ok(view)
    }
    throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
  }

  if (path === '/rea/api/chat/search') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const query = (url.searchParams.get('q') ?? '').trim().slice(0, 200)
    if (query === '') return ok([] as ConversationSearchHit[])
    return ok(await deps.history.search(query))
  }

  if (path === '/rea/api/subagents') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const requested = (url.searchParams.get('conversationId') ?? '').trim()
    const conversationId = requested === '' ? (await deps.history.read()).conversationId : requested
    return ok(await deps.subagents(conversationId))
  }

  if (path === '/rea/api/subagents/cancel') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const body = asRecord(request.body)
    const sessionId = typeof body.id === 'string' ? body.id.trim() : ''
    if (sessionId === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'id is required')
    deps.cancelSubagent(sessionId)
    return ok({ canceled: true })
  }

  if (path === '/rea/api/models') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    return ok(await deps.models())
  }

  if (path === '/rea/api/drives') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    return ok(await deps.listDrives())
  }

  if (path === '/rea/api/folder/pick') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const body = asRecord(request.body)
    const defaultPath = typeof body.defaultPath === 'string' && body.defaultPath.trim() !== ''
      ? body.defaultPath.trim().slice(0, 4096)
      : undefined
    return ok({ path: await deps.pickFolder(defaultPath) })
  }

  if (path === '/rea/api/files/import') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const body = asRecord(request.body)
    return ok(await deps.importFile(body.name, body.data))
  }

  if (path === '/rea/api/tree') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const dir = url.searchParams.get('dir')
    if (dir === null || dir.trim() === '') {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'dir is required')
    }
    return ok(await deps.listDir(dir.trim()))
  }

  if (path === '/rea/api/catalog') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    return ok(deps.catalog())
  }

  if (path === '/rea/api/jobs') {
    if (method === 'GET') return ok(await deps.jobs.list())
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    let jobRequest = parseJobRequest(request.body)
    // Shared with the CLI: target, selector and runtime checks have one order
    // and one error exit, so the HTTP and command paths cannot drift.
    jobRequest = (await prepareJob(jobRequest, {
      runtime: deps.runtime,
      inspectTarget: deps.targetInfo,
    })).request

    const view = deps.jobs.start(jobRequest)
    return { status: 202, body: { ok: true, data: view } }
  }

  const jobMatch = /^\/rea\/api\/jobs\/([^/]+)$/.exec(path)
  if (jobMatch !== null) {
    let id: string
    try {
      id = decodeURIComponent(jobMatch[1] as string)
    } catch {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'malformed job id')
    }
    if (method === 'GET') {
      const view = await deps.jobs.get(id)
      if (view === undefined) throw new ReaError(ERROR_CODES.JOB_NOT_FOUND, `unknown job ${id}`)
      return ok(view)
    }
    if (method === 'DELETE') {
      return ok(await deps.jobs.cancel(id))
    }
    throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
  }

  if (path === '/rea/api/questions') {
    if (method !== 'GET') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const conversation = url.searchParams.get('conversation')
    if (conversation === null || conversation.trim() === '') {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversation is required')
    }
    return ok({ pending: pendingQuestions(conversation.trim()) })
  }

  if (path === '/rea/api/questions/respond') {
    if (method !== 'POST') throw new ReaError(ERROR_CODES.METHOD_NOT_ALLOWED, `${method} is not allowed`)
    const body = asRecord(request.body)
    const conversationId = typeof body.conversationId === 'string' ? body.conversationId.trim() : ''
    const rpcId = typeof body.rpcId === 'string' ? body.rpcId.trim() : ''
    if (conversationId === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required')
    if (rpcId === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'rpcId is required')
    if (body.cancelled === true) {
      return ok(respondQuestion({ conversationId, rpcId, response: { ok: false, code: 'cancelled' } }))
    }
    const answer = asAnswerBatch(body.answer)
    if (answer === null) {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'answer must be { answers: [{ id, selected }] }')
    }
    return ok(respondQuestion({ conversationId, rpcId, response: { ok: true, answer } }))
  }

  throw new ReaError(ERROR_CODES.NOT_FOUND, `no route for ${method} ${path}`)
}

/**
 * Run one model turn and append it to the durable conversation.
 *
 * @param deps - route dependencies.
 * @param request - parsed chat request.
 * @param hooks - streaming delta callback and abort signal.
 * @returns the model answer plus the turns the Host stored.
 */
async function answerTurn(
  deps: RouteDeps,
  request: ChatRequest,
  hooks: { onDelta?: (text: string) => void; onEvent?: (event: RunEvent) => void; signal?: AbortSignal } = {},
): Promise<ChatResponse> {
  // One read serves both the replay and the workspace/stats lookup; the turn
  // used to copy the same O(T) transcript twice.
  const needView = request.mode !== 'annotate' || request.history === undefined
  const view = needView ? await deps.history.read(request.conversationId) : undefined
  const history = request.history ?? (view === undefined ? [] : historyFromView(view))
  let workspace: string | undefined
  let conversationId: string | undefined
  let priorStats: RunStats | undefined
  if (request.mode !== 'annotate' && view !== undefined) {
    workspace = absoluteWorkspace(view.workspace)
    conversationId = view.conversationId
    priorStats = [...view.turns].reverse().find(turn => turn.role === 'assistant')?.stats
  }
  const response =
    request.mode === 'annotate'
      ? await deps.chat({ ...request, history })
      : await chatStreamTurn(deps, request, history, {
        onDelta: hooks.onDelta ?? (() => {}),
        ...(hooks.onEvent === undefined ? {} : { onEvent: hooks.onEvent }),
        signal: hooks.signal ?? new AbortController().signal,
        ...(conversationId === undefined ? {} : { conversationId }),
        ...(workspace === undefined ? {} : { workspace }),
        priorTurns: history,
        ...(priorStats === undefined ? {} : { priorStats }),
      })
  if (request.mode === 'annotate') return response

  const stored = await deps.history.append(
    [
      { role: 'user', text: request.message },
      {
        role: 'assistant',
        text: response.reply,
        ...(response.model === undefined ? {} : { model: response.model }),
        ...(response.ops.length === 0 ? {} : { ops: response.ops }),
        ...(response.stats === undefined ? {} : { stats: response.stats }),
        ...(response.trace === undefined ? {} : { trace: response.trace }),
        ...(response.context === undefined ? {} : { context: response.context }),
        ...(response.activity === undefined ? {} : { activity: response.activity }),
      },
    ],
    request.conversationId,
  )
  return { ...response, turns: stored.turns, conversationId: stored.conversationId }
}

/** Exactly the hook bag `deps.chatStream` takes for one streamed turn. */
interface ChatStreamHooks {
  onDelta: (text: string) => void
  onEvent?: (event: RunEvent) => void
  signal: AbortSignal
  conversationId?: string
  workspace?: string
  priorTurns: ChatTurn[]
  priorStats?: RunStats
}

/**
 * Run one streamed turn and keep its partial answer when it fails.
 *
 * A failed turn used to vanish from history: the user saw a half answer, reloaded,
 * and could not find it. The failure now appends the user message and the partial
 * reply tagged with its state, then rethrows so the SSE still ends with the
 * documented `error` frame. A turn truncated before any text (max-tokens) is
 * persisted too: the empty row keeps the failure visible after a reload instead
 * of leaving only the user message behind.
 *
 * @param deps - route dependencies.
 * @param request - parsed chat request.
 * @param history - prior turns handed to the agent.
 * @param hooks - streaming hooks assembled by `answerTurn`.
 * @returns the successful answer.
 */
async function chatStreamTurn(
  deps: RouteDeps,
  request: ChatRequest,
  history: ChatTurn[],
  hooks: ChatStreamHooks,
): Promise<ChatResponse> {
  try {
    return await deps.chatStream({ ...request, history }, hooks)
  } catch (error) {
    if (error instanceof TurnFailureError) await persistPartial(deps, request, error)
    throw error
  }
}

/** Append the user message and the partial answer of one failed turn. */
async function persistPartial(deps: RouteDeps, request: ChatRequest, error: TurnFailureError): Promise<void> {
  const partial = error.partial
  const turns: TurnInput[] = [
    { role: 'user', text: request.message },
    {
      role: 'assistant',
      text: partial.reply,
      state: partial.state,
      reason: partial.reason,
      ...(partial.stats === undefined ? {} : { stats: partial.stats }),
      ...(partial.trace.length === 0 ? {} : { trace: partial.trace }),
      ...(partial.context.length === 0 ? {} : { context: partial.context }),
      ...(partial.activity.length === 0 ? {} : { activity: partial.activity }),
    },
  ]
  try {
    await deps.history.append(turns, request.conversationId)
  } catch {
    // History is a best-effort side channel; it must not mask the turn failure.
  }
}

/** Only an absolute folder may become the agent cwd. */
function absoluteWorkspace(workspace: string): string | undefined {
  if (workspace === '' || workspace === '未分组') return undefined
  if (/^[A-Za-z]:[\\/]/.test(workspace) || workspace.startsWith('/')) return workspace
  return undefined
}

/** The last twelve turns the model needs, projected from one stored view. */
function historyFromView(view: ChatHistoryView): ChatTurn[] {
  return view.turns.slice(-12).map(turn => ({ role: turn.role, text: turn.text, at: turn.at }))
}

/**
 * Bridge a streamed model turn into SSE frames.
 *
 * Frames: `delta` (decoded reply text), `done` (the full `ChatResponse`), and
 * `error` (a `ReaError` payload). Errors after the stream has started are
 * delivered as the last frame instead of an HTTP status, because the status
 * line was already sent.
 */
async function* streamTurn(
  deps: RouteDeps,
  request: ChatRequest,
  signal: AbortSignal,
): AsyncGenerator<string> {
  const queue: string[] = []
  let head = 0
  let wake: (() => void) | null = null
  let finished = false
  let closed = false

  const emit = (frame: string): void => {
    if (closed) return
    queue.push(frame)
    const resume = wake
    wake = null
    resume?.()
  }
  const send = (event: string, data: unknown): void => {
    if (closed) return
    emit(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  }

  const task = answerTurn(deps, request, {
    onDelta: text => send('delta', { text }),
    onEvent: event => send('run', event),
    signal,
  })
    .then(response => send('done', response))
    .catch(error => send('error', errorPayload(error)))
    .finally(() => {
      finished = true
      const resume = wake
      wake = null
      resume?.()
    })

  try {
    while (!finished || head < queue.length) {
      if (head >= queue.length) {
        queue.length = 0
        head = 0
        await new Promise<void>(resolve => {
          wake = resolve
        })
      }
      while (head < queue.length) yield queue[head++] as string
      if (head >= queue.length) {
        queue.length = 0
        head = 0
      }
    }
  } finally {
    // 客户端断开只结束这条 SSE；回合本身继续跑并落盘，不再往已关闭的队列堆帧。
    closed = true
    queue.length = 0
    head = 0
  }
  await task
}

function parseJobRequest(body: unknown): JobRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body must be a JSON object')
  }
  const source = body as Record<string, unknown>
  if (!isJobKind(source.kind)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'kind must be a known job kind')
  }
  const request: JobRequest = { kind: source.kind }
  if (typeof source.target === 'string') request.target = source.target
  if (typeof source.selector === 'string') request.selector = source.selector
  if (typeof source.provider === 'string') request.provider = source.provider
  return request
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function parseChatRequest(body: unknown): ChatRequest {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'request body must be a JSON object')
  }
  const source = body as Record<string, unknown>
  if (typeof source.message !== 'string' || source.message.trim() === '') {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'message is required')
  }
  const request: ChatRequest = { message: source.message.trim().slice(0, 8000) }
  if (typeof source.conversationId === 'string' && source.conversationId.trim() !== '') {
    request.conversationId = source.conversationId.trim().slice(0, 80)
  }
  if (typeof source.model === 'object' && source.model !== null && !Array.isArray(source.model)) {
    const model = source.model as Record<string, unknown>
    if (typeof model.provider === 'string' && typeof model.model === 'string') {
      request.model = {
        provider: model.provider.trim().slice(0, 80),
        model: model.model.trim().slice(0, 120),
      }
      if (request.model.provider === '' || request.model.model === '') {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'model route is incomplete')
      }
    }
  }
  if (Array.isArray(source.history)) {
    request.history = source.history
      .flatMap(item => {
        if (typeof item !== 'object' || item === null) return []
        const turn = item as Record<string, unknown>
        if (turn.role !== 'user' && turn.role !== 'assistant') return []
        if (typeof turn.text !== 'string') return []
        return [
          {
            role: turn.role as 'user' | 'assistant',
            text: turn.text.slice(0, 4000),
            at: typeof turn.at === 'number' ? turn.at : undefined,
          },
        ]
      })
      .slice(-12)
  }
  if (source.mode === 'annotate') request.mode = 'annotate'
  if (source.profile !== undefined) {
    if (!isCapabilityProfile(source.profile)) {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'profile must be full, safe-chat or rea-readonly')
    }
    request.profile = source.profile
  }
  if (source.replay !== undefined) {
    if (typeof source.replay !== 'object' || source.replay === null || Array.isArray(source.replay)) {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'replay must be { turns?, chars? }')
    }
    const replay = source.replay as Record<string, unknown>
    const replayBudget: { turns?: number; chars?: number } = {}
    if (replay.turns !== undefined) {
      if (typeof replay.turns !== 'number') {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'replay.turns must be a number')
      }
      replayBudget.turns = replay.turns
    }
    if (replay.chars !== undefined) {
      if (typeof replay.chars !== 'number') {
        throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'replay.chars must be a number')
      }
      replayBudget.chars = replay.chars
    }
    request.replay = replayBudget
  }
  if (typeof source.resultText === 'string') request.resultText = source.resultText.slice(0, 40_000)
  if (typeof source.lastResult === 'object' && source.lastResult !== null) {
    const result = source.lastResult as Record<string, unknown>
    if (isJobKind(result.kind) && typeof result.state === 'string') {
      request.lastResult = {
        kind: result.kind,
        state: result.state as never,
        ...(typeof result.target === 'string' ? { target: result.target } : {}),
        ...(typeof result.text === 'string' ? { text: result.text.slice(0, 8000) } : {}),
        ...(typeof result.durationMs === 'number' ? { durationMs: result.durationMs } : {}),
      }
    }
  }
  return request
}
