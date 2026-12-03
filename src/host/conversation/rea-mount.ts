/**
 * 把 vendor 的 dsh-rea 宿主半挂到 `/des-design/api/rea/*`。
 *
 * 只做载体适配：Hono 的 Request/Response ↔ rea 的 carrier-neutral
 * `ApiRequest`/`ApiResponse`；服务依赖从宿主 `ctx.get(...)` 取，缺失时返回
 * 明确降级值，不自造第二套对话实现。
 *
 * 白名单约束（SPEC-P6 §5）：本文件属于适配层，不改 vendor 内部逻辑。
 */

import { execFile } from 'node:child_process'
import { readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import type { Context, Hono } from 'hono'

import {
  ERROR_CODES,
  ReaError,
  type CatalogView,
  type DirEntry,
  type DirView,
  type DriveEntry,
  type DriveListView,
  type McpInfo,
  type ModelCatalogView,
  type ModelProviderView,
  type RuntimeInfo,
  type TargetInfo,
} from '../../vendor/rea/shared/contract.js'
import { validateTargetInput } from '../../vendor/rea/shared/target.js'
import {
  cancelAgentTurn,
  disposeAgents,
  runAgentTurn,
  type AgentFactoryLike,
} from '../../vendor/rea/host/agent.js'
import type { ChatResponse } from '../../vendor/rea/shared/contract.js'
import { runChat, type LlmLike } from '../../vendor/rea/host/chat.js'
import { pickFolder, type NativeDirectoryPicker } from '../../vendor/rea/host/folder-picker.js'
import { ConversationStore } from '../../vendor/rea/host/history.js'
import { saveDroppedFile } from '../../vendor/rea/host/imports.js'
import { handleApi, statusForError, type RouteDeps } from '../../vendor/rea/host/routes.js'
import { asSubagentService, interruptSubagent, listSubagents } from '../../vendor/rea/host/subagents.js'
import { modelAttrs, redactAttrs, type TraceAttrs } from '../../shared/trace.js'
import type { TraceRecorder } from '../trace/recorder.js'

const runFile = promisify(execFile)
const STAT_TIMEOUT_MS = 3_000
const MAX_DIR_ENTRIES = 300

/** REA 文件选择器愿意列出的扩展名（沿用 rea 的集合，不改语义）。 */
const PICKER_EXTENSIONS = new Set([
  '.exe', '.dll', '.sys', '.so', '.dylib', '.bin', '.elf', '.apk', '.jar',
  '.msi', '.js', '.pcap', '.pcapng', '.hex', '.rom',
])

/** 宿主能给 rea 依赖面提供的东西；全部可选，缺失即降级。 */
export interface ReaHostDeps {
  dataDir: string
  llm?: LlmLike | undefined
  selection?: (() => { provider: string; model: string } | null) | undefined
  /** 宿主 agent 工厂；类型由 vendor 契约约束，入口处只做一次 cast。 */
  agents?: unknown
  subagents?: unknown
  directoryPicker?: NativeDirectoryPicker | undefined
  /** 模型目录；缺省时模型选择器只显示当前选择，不假装有提供方。 */
  providers?: (() => Promise<ModelProviderView[]>) | undefined
  /** 旁路追踪；缺省不记录。 */
  trace?: TraceRecorder | undefined
}

/** `chatStream` 的挂钩面：沿用 RouteDeps 的声明，避免手抄一份。 */
type StreamHooks = Parameters<RouteDeps['chatStream']>[1]
/** `chatStream` 的请求面。 */
type StreamRequest = Parameters<RouteDeps['chatStream']>[0]

/** 模型选择器缺省时返回 null，调用方据此报 NO_MODEL 而不是假装有默认模型。 */
type Selection = () => { provider: string; model: string } | null

/** 把可选项拼进 Agent 回合入参；缺省字段不写，让 vendor 走自己的默认。 */
function agentTurnInput(conversationId: string, request: StreamRequest, hooks: StreamHooks, model: { provider: string; model: string } | undefined) {
  return {
    conversationId,
    message: request.message,
    onDelta: hooks.onDelta,
    signal: hooks.signal,
    ...(hooks.workspace === undefined ? {} : { cwd: hooks.workspace }),
    ...(model === undefined ? {} : { model }),
    ...(hooks.priorTurns === undefined ? {} : { priorTurns: hooks.priorTurns }),
    ...(hooks.priorStats === undefined ? {} : { priorStats: hooks.priorStats }),
    ...(hooks.onEvent === undefined ? {} : { onEvent: hooks.onEvent }),
  }
}

/** 把 rea 回合的统计摊平成追踪属性；宿主没给 usage 时留空，不估算。 */
function turnUsage(response: ChatResponse): TraceAttrs {
  const stats = (response as { stats?: { turns?: number; inputTokens?: number; outputTokens?: number } }).stats
  return redactAttrs({ turns: stats?.turns, tokensIn: stats?.inputTokens, tokensOut: stats?.outputTokens })
}

/**
 * 给一条对话路径套模型事件：开始 + 结束两段，失败也留痕。
 *
 * 追踪是旁路：`trace` 缺省时直接执行原逻辑，零额外开销。
 */
async function traced<T>(
  trace: TraceRecorder | undefined,
  name: string,
  route: { provider: string; model: string } | null,
  run: () => Promise<T>,
  usage: (result: T) => TraceAttrs,
): Promise<T> {
  if (trace === undefined) return run()
  const span = trace.span({ kind: 'model', name, attrs: route === null ? {} : modelAttrs(route) })
  const started = Date.now()
  try {
    const result = await run()
    span.end({ status: 'ok', durationMs: Date.now() - started, attrs: usage(result) })
    return result
  } catch (error) {
    const code = typeof (error as { code?: unknown }).code === 'string' ? String((error as { code?: unknown }).code) : 'INTERNAL'
    span.end({ status: 'error', durationMs: Date.now() - started, error: { code, message: error instanceof Error ? error.message : String(error) } })
    throw error
  }
}

/**
 * 选流式回合走哪条路：批注模式或没有 agent 工厂时走裸模型，其余走 rea 的 Agent 回合。
 *
 * @param deps - 宿主依赖。
 * @param agents - 宿主注入的 agent 工厂；缺省说明这个 profile 没接 agent。
 * @param selection - 模型选择器。
 */
async function streamTurn(deps: ReaHostDeps, agents: AgentFactoryLike | undefined, selection: Selection, request: StreamRequest, hooks: StreamHooks): Promise<ChatResponse> {
  const route = request.model ?? selection()
  if (request.mode === 'annotate' || agents === undefined) {
    return traced(deps.trace, 'rea.chat', route ?? null, () => runChat({ llm: deps.llm, selection }, request, hooks), turnUsage)
  }
  const conversationId = hooks.conversationId ?? request.conversationId
  if (conversationId === undefined) throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required')
  return traced(deps.trace, 'rea.agent', route ?? null, () => runAgentTurn(agents, agentTurnInput(conversationId, request, hooks, route ?? undefined)), turnUsage)
}

/** 会话存储目录：复用 rea 的布局（`<dataDir>/conversations`）。 */
export function createReaDeps(deps: ReaHostDeps): RouteDeps {
  const store = new ConversationStore(deps.dataDir)
  const selection = deps.selection ?? ((): { provider: string; model: string } | null => null)
  // 宿主注入的 agent 工厂与 rea 的契约同名同形；只有 setup 返回类型更宽，入口 cast 一次。
  const agents = deps.agents as AgentFactoryLike | undefined

  return {
    runtime: async (): Promise<RuntimeInfo> => runtimeView(),
    // 设计场景不挂 REA 的 MCP；connected=false 让工作台隐藏 MCP 入口。
    mcp: async (): Promise<McpInfo> => ({ serverName: 'rea', connected: false, toolCount: 0 }),
    jobs: emptyJobs(),
    // 重启是 REA 专属运维能力；设计域返回 503，由挂载层拦截。
    restart: async (): Promise<void> => {
      throw new ReaError(ERROR_CODES.REA_NOT_INSTALLED, 'restart is not supported by des-design')
    },
    // 设计域不提供逆向文件格式与本地引擎探测：能力表给空数组，结构仍然合法。
    catalog: (): CatalogView => ({ generatedFor: 'des-design', families: [], capabilities: { formats: [], providers: [] } }),
    models: async (): Promise<ModelCatalogView> => ({
      current: selection(),
      providers: deps.providers === undefined ? [] : await deps.providers(),
    }),
    targetInfo: async (path: string): Promise<TargetInfo> => {
      throw new ReaError(ERROR_CODES.INVALID_TARGET, `not a design target: ${path}`)
    },
    chat: request => runChat({ llm: deps.llm, selection }, request),
    chatStream: (request, hooks) => streamTurn(deps, agents, selection, request, hooks),
    cancelChat: conversationId => cancelAgentTurn(conversationId),
    history: store,
    listDir: inspectDirectory,
    listDrives: inspectDrives,
    pickFolder: (defaultPath?: string) => pickFolder(defaultPath, { directoryPicker: deps.directoryPicker }),
    importFile: (name, data) => saveDroppedFile(deps.dataDir, name, data),
    subagents: conversationId => listSubagents(asSubagentService(deps.subagents), conversationId),
    cancelSubagent: sessionId => interruptSubagent(asSubagentService(deps.subagents), sessionId),
    maxJobs: 1,
  }
}

/** 请求体读取结果：`ok=false` 表示不是合法 JSON，由挂载层直接回 400。 */
type BodyRead = { ok: true; body: unknown } | { ok: false }

async function readBody(context: Context): Promise<BodyRead> {
  if (context.req.method === 'GET' || context.req.method === 'HEAD') return { ok: true, body: undefined }
  const text = await context.req.text()
  if (text.trim() === '') return { ok: true, body: undefined }
  try {
    return { ok: true, body: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

/** 转给 rea 的 `handleApi`：SSE 走流式回包，其余按 JSON 回包。 */
async function forwardRoute(context: Context, target: string, body: unknown, controller: AbortController, routeDeps: RouteDeps): Promise<Response> {
  const response = await handleApi(
    { method: context.req.method, url: target, ...(body === undefined ? {} : { body }), signal: controller.signal },
    routeDeps,
  )
  if (response.sse !== undefined) return sseResponse(response.sse, controller)
  return context.json(response.body as Record<string, unknown>, response.status as 200)
}

/** 统一错误出口：rea 错误走自己的 payload，其余折成 INTERNAL。 */
function errorPayloadOf(error: unknown): { status: number; payload: unknown } {
  const status = statusForError(error)
  const payload = error instanceof ReaError
    ? error.toPayload()
    : { code: ERROR_CODES.INTERNAL, message: error instanceof Error ? error.message : String(error) }
  return { status, payload }
}

/**
 * 挂载 `/rea/api/*` 的转发层。
 *
 * @param app - Hono 实例（已带 `/des-design/api` 前缀路由）。
 * @param routeDeps - rea 的服务依赖面。
 */
export function mountReaRoutes(app: Hono, routeDeps: RouteDeps): void {
  app.all('/des-design/api/rea/*', async context => {
    const url = new URL(context.req.url)
    const suffix = url.pathname.slice('/des-design/api/rea'.length)
    const target = `/rea/api${suffix}${url.search}`

    if (target === '/rea/api/restart') {
      return context.json(
        { ok: false, error: { code: 'REA_NOT_INSTALLED', message: 'restart is not supported by des-design' } },
        503,
      )
    }

    const read = await readBody(context)
    if (!read.ok) {
      return context.json({ ok: false, error: { code: ERROR_CODES.INVALID_REQUEST, message: 'request body is not valid JSON' } }, 400)
    }

    const controller = new AbortController()
    const abort = (): void => controller.abort()
    context.req.raw.signal.addEventListener('abort', abort, { once: true })
    try {
      return await forwardRoute(context, target, read.body, controller, routeDeps)
    } catch (error) {
      const { status, payload } = errorPayloadOf(error)
      return context.json({ ok: false, error: payload }, status as 400)
    } finally {
      context.req.raw.signal.removeEventListener('abort', abort)
    }
  })
}

/** 释放 rea 的活 agent（插件 dispose 时调用）。 */
export async function disposeRea(): Promise<void> {
  await disposeAgents()
}

function sseResponse(frames: AsyncIterable<string>, controller: AbortController): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(inner) {
      try {
        for await (const frame of frames) {
          if (controller.signal.aborted) break
          inner.enqueue(encoder.encode(frame))
        }
      } finally {
        await (frames as AsyncGenerator<string>).return?.(undefined)
        inner.close()
      }
    },
    cancel() {
      controller.abort()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

/** 设计场景不安装 REA 运行时；返回结构合法的空视图，避免工作台报错。 */
function runtimeView(): RuntimeInfo {
  return {
    nodePath: process.execPath,
    nodeVersion: process.version,
    nodeCompatible: true,
    reaScript: '',
    reaInstalled: false,
    reaSupported: false,
    ghidraPath: '',
    ghidraPresent: false,
    javaPath: '',
    javaPresent: false,
  }
}

function emptyJobs(): RouteDeps['jobs'] {
  return {
    start: async () => {
      throw new ReaError(ERROR_CODES.JOB_NOT_FOUND, 'design plugin does not run REA jobs')
    },
    get: () => undefined,
    cancel: () => false,
    list: () => [],
    runningCount: () => 0,
  } as unknown as RouteDeps['jobs']
}

async function withTimeout<T>(value: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      value,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms)
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function inspectDrives(): Promise<DriveListView> {
  const candidates: DriveEntry[] =
    process.platform === 'win32'
      ? Array.from({ length: 26 }, (_, index) => {
          const letter = String.fromCharCode(65 + index)
          return { name: `${letter}:`, path: `${letter}:\\`, kind: 'drive' as const }
        })
      : [{ name: '/', path: '/', kind: 'drive' as const }]

  const drives = (
    await Promise.all(
      candidates.map(async candidate => {
        try {
          if ((await withTimeout(stat(candidate.path), STAT_TIMEOUT_MS)).isDirectory()) return candidate
        } catch {
          // 不存在或不可读的盘符直接不列出。
        }
        return null
      }),
    )
  ).filter((entry): entry is DriveEntry => entry !== null)

  const home = homedir()
  const desktops = [join(home, 'Desktop'), join(home, 'OneDrive', 'Desktop'), join(home, '桌面')]
  let desktop: DriveEntry | null = null
  for (const path of desktops) {
    try {
      if ((await withTimeout(stat(path), STAT_TIMEOUT_MS)).isDirectory()) {
        desktop = { name: '桌面', path, kind: 'desktop' }
        break
      }
    } catch {
      // 继续尝试下一个桌面路径。
    }
  }
  return { drives, desktop }
}

async function inspectDirectory(dir: string): Promise<DirView> {
  const target = validateTargetInput(dir)
  if (!target.ok) throw new ReaError(ERROR_CODES.INVALID_TARGET, target.reason)

  let resolved: string
  try {
    resolved = await withTimeout(realpath(target.path), STAT_TIMEOUT_MS)
  } catch {
    throw new ReaError(ERROR_CODES.TARGET_NOT_FOUND, `directory not found: ${dir}`)
  }

  const info = await withTimeout(stat(resolved), STAT_TIMEOUT_MS)
  if (!info.isDirectory()) throw new ReaError(ERROR_CODES.INVALID_TARGET, `not a directory: ${dir}`)

  const names = (await withTimeout(readdir(resolved), STAT_TIMEOUT_MS))
  const truncated = names.length > MAX_DIR_ENTRIES
  const visible = names.slice(0, MAX_DIR_ENTRIES)
  const entries: DirEntry[] = []
  for (const name of visible) {
    const path = join(resolved, name)
    try {
      const entry = await withTimeout(stat(path), STAT_TIMEOUT_MS)
      if (entry.isDirectory()) {
        entries.push({ name, path, isDirectory: true })
        continue
      }
      const dot = name.lastIndexOf('.')
      const ext = dot === -1 ? '' : name.slice(dot).toLowerCase()
      if (!PICKER_EXTENSIONS.has(ext)) continue
      entries.push({ name, path, isDirectory: false, sizeBytes: entry.size })
    } catch {
      // 读不到的单条不阻断整张目录表。
    }
  }

  const parent = dirnameOf(resolved) === '' ? null : dirnameOf(resolved)
  return { dir: resolved, parent, entries, truncated }
}

function dirnameOf(path: string): string {
  const index = path.lastIndexOf('\\') >= 0 ? path.lastIndexOf('\\') : path.lastIndexOf('/')
  return index <= 0 ? '' : path.slice(0, index)
}

/** 预留给后续 `/jobs` 真实现的启动器（当前未使用，保持适配层完整）。 */

