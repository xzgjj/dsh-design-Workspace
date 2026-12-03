/**
 * Browser-side client for `/rea/api/*`.
 *
 * Every helper takes a `fetch` implementation so tests can run without a
 * server. Failures are thrown as {@link ApiError} with the Host's error code.
 */

import type {
  CatalogView,
  ChatHistoryView,
  ChatRequest,
  ChatResponse,
  ConversationSearchHit,
  DirView,
  DriveListView,
  ImportedFileView,
  JobRequest,
  JobView,
  ModelCatalogView,
  PickFolderView,
  RunEvent,
  StatusSnapshot,
  SubagentListView,
} from '../shared/contract.js'

/** Minimal readable stream the SSE reader needs (DOM and Node share the shape). */
export interface StreamReader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>
}

/** Fetch-compatible function. */
export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal; cache?: string },
) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
  body?: { getReader(): StreamReader } | null
}>

/** Error carrying the Host's machine-readable code. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

interface ApiEnvelope {
  ok?: unknown
  data?: unknown
  error?: { code?: unknown; message?: unknown }
}

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError'
}

async function call<T>(
  fetchImpl: FetchLike,
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  let response: Awaited<ReturnType<FetchLike>>
  try {
    response = await fetchImpl(path, {
      method: init?.method ?? 'GET',
      headers: init?.body === undefined ? {} : { 'content-type': 'application/json' },
      ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init?.signal === undefined ? {} : { signal: init.signal }),
      cache: 'no-store',
    })
  } catch (error) {
    if (isAbort(error)) throw new ApiError('CANCELED', 'request aborted', 0)
    throw new ApiError('INTERNAL', error instanceof Error ? error.message : String(error), 0)
  }
  let payload: ApiEnvelope
  try {
    payload = (await response.json()) as ApiEnvelope
  } catch {
    throw new ApiError('INTERNAL', `HTTP ${response.status}: response is not JSON`, response.status)
  }
  if (payload.ok === true) return payload.data as T
  const code = typeof payload.error?.code === 'string' ? payload.error.code : 'INTERNAL'
  const message = typeof payload.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`
  throw new ApiError(code, message, response.status)
}

/** Read the status snapshot; `force` bypasses the Host's runtime cache. */
export function getStatus(fetchImpl: FetchLike, force = false): Promise<StatusSnapshot> {
  return call<StatusSnapshot>(fetchImpl, force ? '/rea/api/status?refresh=1' : '/rea/api/status')
}

/** Read the tool catalog. */
export function getCatalog(fetchImpl: FetchLike): Promise<CatalogView> {
  return call<CatalogView>(fetchImpl, '/rea/api/catalog')
}

/** One model turn: planning chat or result annotation. */
export function chat(fetchImpl: FetchLike, request: ChatRequest): Promise<ChatResponse> {
  return call<ChatResponse>(fetchImpl, '/rea/api/chat', { method: 'POST', body: request })
}

/** Callbacks for a streamed turn. */
export interface ChatStreamHandlers {
  /** Decoded reply text, emitted while the model is still writing. */
  onDelta: (text: string) => void
  /** Agent loop progress: turn/step/tool/stats frames. */
  onEvent?: (event: RunEvent) => void
}

/**
 * Stream one model turn over SSE.
 *
 * Falls back to the plain endpoint when the carrier does not expose a body
 * (older Host, or a fetch mock in tests), so the page never loses the answer
 * because streaming was unavailable.
 *
 * @param fetchImpl - fetch implementation.
 * @param request - the turn to run.
 * @param handlers - delta callback.
 * @param signal - aborts the request and the model call behind it.
 * @returns the settled answer.
 */
export async function chatStream(
  fetchImpl: FetchLike,
  request: ChatRequest,
  handlers: ChatStreamHandlers,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  let response: Awaited<ReturnType<FetchLike>>
  try {
    response = await fetchImpl('/rea/api/chat/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      ...(signal === undefined ? {} : { signal }),
    })
  } catch (error) {
    if (isAbort(error)) throw new ApiError('CANCELED', 'request aborted', 0)
    throw new ApiError('INTERNAL', error instanceof Error ? error.message : String(error), 0)
  }
  const body = response.body
  if (!response.ok || body == null || typeof body.getReader !== 'function') {
    return chat(fetchImpl, request)
  }

  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let settled: ChatResponse | null = null
  let failure: ApiError | null = null

  const handleFrame = (frame: string): void => {
    let event = 'message'
    const dataLines: string[] = []
    for (const line of frame.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (dataLines.length === 0) return
    let payload: unknown
    try {
      payload = JSON.parse(dataLines.join('\n'))
    } catch {
      return
    }
    if (event === 'delta') {
      const text = (payload as { text?: unknown }).text
      if (typeof text === 'string') handlers.onDelta(text)
      return
    }
    if (event === 'run') {
      handlers.onEvent?.(payload as RunEvent)
      return
    }
    if (event === 'done') {
      settled = payload as ChatResponse
      return
    }
    if (event === 'error') {
      const error = payload as { code?: unknown; message?: unknown }
      failure = new ApiError(
        typeof error.code === 'string' ? error.code : 'INTERNAL',
        typeof error.message === 'string' ? error.message : 'stream failed',
        response.status,
      )
    }
  }

  for (;;) {
    const chunk = await reader.read()
    if (chunk.done) break
    if (chunk.value === undefined) continue
    buffer += decoder.decode(chunk.value, { stream: true })
    let split = buffer.indexOf('\n\n')
    while (split >= 0) {
      const frame = buffer.slice(0, split)
      buffer = buffer.slice(split + 2)
      if (frame.trim() !== '') handleFrame(frame)
      split = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim() !== '') handleFrame(buffer)
  if (failure !== null) throw failure
  if (settled === null) throw new ApiError('INTERNAL', 'stream ended without a result', response.status)
  return settled
}

/** Read one conversation (active by default) plus the rail summaries. */
export function getHistory(fetchImpl: FetchLike, conversationId?: string): Promise<ChatHistoryView> {
  const suffix =
    conversationId === undefined || conversationId === ''
      ? ''
      : `?conversation=${encodeURIComponent(conversationId)}`
  return call<ChatHistoryView>(fetchImpl, `/rea/api/chat/history${suffix}`)
}

/** Start a new conversation, optionally filed under a workspace folder. */
export function createConversation(
  fetchImpl: FetchLike,
  workspace?: string,
): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, '/rea/api/chat/history', {
    method: 'POST',
    body: workspace === undefined ? {} : { workspace },
  })
}

/** Clear one conversation (active by default); the transcript stays as a thread. */
export function clearHistory(
  fetchImpl: FetchLike,
  conversationId?: string,
): Promise<ChatHistoryView> {
  const suffix =
    conversationId === undefined || conversationId === ''
      ? ''
      : `?conversation=${encodeURIComponent(conversationId)}`
  return call<ChatHistoryView>(fetchImpl, `/rea/api/chat/history${suffix}`, { method: 'DELETE' })
}

/** Read the model routes the Host can use. */
export function getModels(fetchImpl: FetchLike): Promise<ModelCatalogView> {
  return call<ModelCatalogView>(fetchImpl, '/rea/api/models')
}

/** Rename, pin or archive a conversation. */
export function updateConversation(
  fetchImpl: FetchLike,
  id: string,
  patch: { title?: string; pinned?: boolean; archived?: boolean },
): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, '/rea/api/chat/conversation', {
    method: 'PATCH',
    body: { id, ...patch },
  })
}

/** Permanently delete a conversation. */
export function deleteConversation(fetchImpl: FetchLike, id: string): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, `/rea/api/chat/conversation?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

/** Rename a workspace's display name. */
export function renameWorkspace(
  fetchImpl: FetchLike,
  path: string,
  name: string,
): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, '/rea/api/chat/workspace', {
    method: 'PATCH',
    body: { path, name },
  })
}

/** Remove a workspace from the rail (logical only; the folder is untouched). */
export function deleteWorkspace(fetchImpl: FetchLike, path: string): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, `/rea/api/chat/workspace?path=${encodeURIComponent(path)}`, {
    method: 'DELETE',
  })
}

/** Add a workspace folder to the rail without creating a conversation. */
export function addWorkspace(fetchImpl: FetchLike, path: string): Promise<ChatHistoryView> {
  return call<ChatHistoryView>(fetchImpl, '/rea/api/chat/workspace', {
    method: 'POST',
    body: { path },
  })
}

/** Open the operating-system folder dialog for a workspace. */
export function pickFolder(fetchImpl: FetchLike, defaultPath?: string): Promise<PickFolderView> {
  return call<PickFolderView>(fetchImpl, '/rea/api/folder/pick', {
    method: 'POST',
    body: defaultPath === undefined || defaultPath === '' ? {} : { defaultPath },
  })
}

/** Persist one dropped file on the Host and return its absolute local path. */
export function importDroppedFile(
  fetchImpl: FetchLike,
  name: string,
  data: string,
): Promise<ImportedFileView> {
  return call<ImportedFileView>(fetchImpl, '/rea/api/files/import', {
    method: 'POST',
    body: { name, data },
  })
}

/** Read this machine's drives and desktop shortcut for the picker. */
export function listDrives(fetchImpl: FetchLike): Promise<DriveListView> {
  return call<DriveListView>(fetchImpl, '/rea/api/drives')
}

/** Full-text search over conversation titles and turns. */
export function searchConversations(fetchImpl: FetchLike, query: string): Promise<ConversationSearchHit[]> {
  return call<ConversationSearchHit[]>(fetchImpl, `/rea/api/chat/search?q=${encodeURIComponent(query)}`)
}

/** List one directory for the file picker. */
export function listDirectory(fetchImpl: FetchLike, dir: string): Promise<DirView> {
  return call<DirView>(fetchImpl, `/rea/api/tree?dir=${encodeURIComponent(dir)}`)
}

/** Start an analysis job. */
export function startJob(fetchImpl: FetchLike, request: JobRequest): Promise<JobView> {
  return call<JobView>(fetchImpl, '/rea/api/jobs', { method: 'POST', body: request })
}

/** Read one job. */
export function readJob(fetchImpl: FetchLike, id: string, signal?: AbortSignal): Promise<JobView> {
  return call<JobView>(
    fetchImpl,
    `/rea/api/jobs/${encodeURIComponent(id)}`,
    signal === undefined ? {} : { signal },
  )
}

/** Read the recent job list (newest first). */
export function listJobs(fetchImpl: FetchLike): Promise<JobView[]> {
  return call<JobView[]>(fetchImpl, '/rea/api/jobs')
}

/** Cancel one job. */
export function cancelJob(fetchImpl: FetchLike, id: string): Promise<JobView> {
  return call<JobView>(fetchImpl, `/rea/api/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

/** Ask the Host to stop one in-flight agent turn without dropping the SSE stream. */
export function cancelChatTurn(
  fetchImpl: FetchLike,
  conversationId: string,
): Promise<{ canceled: boolean }> {
  return call<{ canceled: boolean }>(fetchImpl, '/rea/api/chat/cancel', {
    method: 'POST',
    body: { conversationId },
  })
}

/** Read the subagent tree under one conversation. */
export function getSubagents(
  fetchImpl: FetchLike,
  conversationId: string,
  signal?: AbortSignal,
): Promise<SubagentListView> {
  const query = conversationId.trim() === '' ? '' : `?conversationId=${encodeURIComponent(conversationId)}`
  return call<SubagentListView>(fetchImpl, `/rea/api/subagents${query}`, signal === undefined ? {} : { signal })
}

/** Stop one child agent's current turn. */
export function cancelSubagent(fetchImpl: FetchLike, id: string): Promise<{ canceled: boolean }> {
  return call<{ canceled: boolean }>(fetchImpl, '/rea/api/subagents/cancel', {
    method: 'POST',
    body: { id },
  })
}

/** Restart the MCP server. */
export function restartServer(fetchImpl: FetchLike): Promise<{ restarted: boolean }> {
  return call<{ restarted: boolean }>(fetchImpl, '/rea/api/restart', { method: 'POST' })
}

/** Whether a job has stopped changing. */
export function isFinished(job: JobView): boolean {
  return job.state === 'succeeded' || job.state === 'failed' || job.state === 'canceled'
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new ApiError('CANCELED', 'polling aborted', 0))
      return
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new ApiError('CANCELED', 'polling aborted', 0))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Poll one job until it reaches a terminal state or the caller aborts.
 *
 * @param fetchImpl - fetch implementation.
 * @param id - job id.
 * @param options - poll interval and abort signal.
 * @returns the terminal job view.
 */
export async function waitForJob(
  fetchImpl: FetchLike,
  id: string,
  options: { intervalMs?: number; signal?: AbortSignal } = {},
): Promise<JobView> {
  const interval = options.intervalMs ?? 700
  for (;;) {
    if (options.signal?.aborted === true) throw new ApiError('CANCELED', 'polling aborted', 0)
    const job = await readJob(fetchImpl, id, options.signal)
    if (isFinished(job)) return job
    await sleep(interval, options.signal)
  }
}
