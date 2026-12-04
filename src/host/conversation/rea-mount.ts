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
import { stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import type { Context, Hono } from 'hono'

import {
  ERROR_CODES,
  ReaError,
  type CatalogView,
  type DirView,
  type DriveEntry,
  type DriveListView,
  type McpInfo,
  type ModelCatalogView,
  type ModelProviderView,
  type RuntimeInfo,
  type TargetInfo,
} from '../../vendor/rea/shared/contract.js'
import { cancelAgentTurn, disposeAgents, runAgentTurn, type AgentFactoryLike } from '../../vendor/rea/host/agent.js'
import type { ChatResponse } from '../../vendor/rea/shared/contract.js'
import { runChat, type LlmLike } from '../../vendor/rea/host/chat.js'
import { pickFolder, type NativeDirectoryPicker } from '../../vendor/rea/host/folder-picker.js'
import { ConversationStore } from '../../vendor/rea/host/history.js'
import { saveDroppedFile } from '../../vendor/rea/host/imports.js'
import { handleApi, statusForError, type RouteDeps } from '../../vendor/rea/host/routes.js'
import { REA_PREFIX } from '../../shared/api-paths.js'
import { asSubagentService, interruptSubagent, listSubagents } from '../../vendor/rea/host/subagents.js'
import { modelAttrs, redactAttrs, type TraceAttrs } from '../../shared/trace.js'
import type { TraceRecorder } from '../trace/recorder.js'
import { inspectDirectory as inspectDir, STAT_TIMEOUT_MS, withTimeout } from './directory.js'
import { sseResponse } from './sse-response.js'

const runFile = promisify(execFile)

/** 宿主能给 rea 依赖面提供的东西；全部可选，缺失即降级。 */
export interface ReaHostDeps {
  dataDir: string
  /** 单步输出预算；省略时由 vendor 用 8192 的默认值。 */
  maxTokens?: number | undefined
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

/**
 * 思考档中继（reasoning effort relay）。
 *
 * vendor 的 `parseChatRequest` 只认 `model.provider/model`，不解析
 * `reasoningEffort`；而 `AgentRunInput` 支持该字段。挂载层在转发前把请求体里的
 * 档位记在会话上，组装回合时取走一次，既不修改 vendor，也不把它变成全局状态。
 *
 * 键是 conversationId；新会话用空串占位，宿主分配 id 之前只有一条待跑回合。
 */
export class EffortRelay {
  private readonly pending = new Map<string, string>()

  /** 记下一次档位；非字符串、空白或过长一律忽略。 */
  remember(conversationId: unknown, effort: unknown): void {
    if (typeof effort !== 'string') return
    const value = effort.trim()
    if (value === '' || value.length > 32) return
    const key = typeof conversationId === 'string' ? conversationId : ''
    this.pending.set(key, value)
  }

  /** 取走并清除；没有则返回 undefined。 */
  take(conversationId: string | undefined): string | undefined {
    const key = conversationId ?? ''
    let value = this.pending.get(key)
    let used = key
    // 新会话在宿主分配 id 之前用空串占位；首轮取不到时回落到它一次。
    if (value === undefined && key !== '') {
      value = this.pending.get('')
      used = ''
    }
    if (value !== undefined) this.pending.delete(used)
    return value
  }

  /** 丢弃某个会话的待用档位；回合根本没跑起来时用，避免串到下一轮。 */
  forget(conversationId: unknown): void {
    const key = typeof conversationId === 'string' ? conversationId : ''
    this.pending.delete(key)
    if (key !== '') this.pending.delete('')
  }
}

/** 进程内中继：一个挂载实例一份，避免跨插件共享。 */
const EFFORT_RELAY = new EffortRelay()

/** 把可选项拼进 Agent 回合入参；缺省字段不写，让 vendor 走自己的默认。 */
function agentTurnInput(
  conversationId: string,
  request: StreamRequest,
  hooks: StreamHooks,
  model: { provider: string; model: string } | null | undefined,
  reasoningEffort: string | undefined,
) {
  return {
    conversationId,
    message: request.message,
    onDelta: hooks.onDelta,
    signal: hooks.signal,
    ...(hooks.workspace === undefined ? {} : { cwd: hooks.workspace }),
    ...(model == null ? {} : { model }),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
    ...(request.profile === undefined ? {} : { profile: request.profile }),
    ...(request.replay === undefined ? {} : { replay: request.replay }),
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
    return traced(deps.trace, 'rea.chat', route, () => runChat({ llm: deps.llm, selection }, request, hooks), turnUsage)
  }
  const conversationId = hooks.conversationId ?? request.conversationId
  if (conversationId === undefined) throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'conversationId is required')
  const effort = EFFORT_RELAY.take(conversationId)
  return traced(deps.trace, 'rea.agent', route, () => runAgentTurn(agents, {
    ...agentTurnInput(conversationId, request, hooks, route, effort),
    ...(deps.maxTokens === undefined ? {} : { maxTokens: deps.maxTokens }),
  }), turnUsage)
}

/** 模型目录：没有 providers 时只回当前选择，不假装有提供方。 */
function modelCatalog(deps: ReaHostDeps, selection: Selection): () => Promise<ModelCatalogView> {
  return async () => ({ current: selection(), providers: deps.providers === undefined ? [] : await deps.providers() })
}

/** 目录选择器：宿主没注入时由 vendor 走原生对话框（无则返回 null）。 */
function folderPicker(deps: ReaHostDeps): (defaultPath?: string) => Promise<string | null> {
  return (defaultPath?: string) => pickFolder(defaultPath, { directoryPicker: deps.directoryPicker })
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
    models: modelCatalog(deps, selection),
    targetInfo: async (path: string): Promise<TargetInfo> => {
      throw new ReaError(ERROR_CODES.INVALID_TARGET, `not a design target: ${path}`)
    },
    chat: request => runChat({ llm: deps.llm, selection }, request),
    chatStream: (request, hooks) => streamTurn(deps, agents, selection, request, hooks),
    cancelChat: conversationId => cancelAgentTurn(conversationId),
    history: store,
    listDir: inspectDirectory,
    listDrives: inspectDrives,
    pickFolder: folderPicker(deps),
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
async function forwardRoute(
  context: Context,
  target: string,
  body: unknown,
  turnController: AbortController,
  transportController: AbortController,
  routeDeps: RouteDeps,
): Promise<Response> {
  const signal = target.startsWith('/rea/api/chat/stream') ? turnController.signal : transportController.signal
  const response = await handleApi(
    { method: context.req.method, url: target, ...(body === undefined ? {} : { body }), signal },
    routeDeps,
  )
  // 两个控制器刻意分开：SSE 取消只关传输；回合由 /chat/cancel 或超时结束。
  if (response.sse !== undefined) return sseResponse(response.sse, transportController)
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
  app.all(`${REA_PREFIX}/*`, async context => {
    const url = new URL(context.req.url)
    const suffix = url.pathname.slice(REA_PREFIX.length)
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

    const turnController = new AbortController()
    const transportController = new AbortController()
    // 客户端断开只影响传输；回合继续跑完并落盘，切回会话能读到结果。
    const abortTransport = (): void => transportController.abort()
    context.req.raw.signal.addEventListener('abort', abortTransport, { once: true })
    // 断开可能发生在监听器挂上之前；补一次同步检查，避免漏掉已取消的请求。
    // 这个信号只代表"客户端真的走了"：传输层按响应侧 close + 请求侧 aborted 判定，
    // 不再拿 `req` 的 close（请求体读完就触发）当断线。
    if (context.req.raw.signal.aborted) transportController.abort()
    const relayKey = typeof (read.body as { conversationId?: string } | undefined)?.conversationId === 'string'
      ? String((read.body as { conversationId: string }).conversationId)
      : ''
    const isChatStream = target.startsWith('/rea/api/chat/stream')
    try {
      // 思考档只对真正跑 agent 的流式回合有意义；在转发前记下，避免 vendor 丢字段。
      if (suffix.startsWith('/chat/stream')) {
        const body = read.body
        if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
          const record = body as Record<string, unknown>
          EFFORT_RELAY.remember(record.conversationId, record.reasoningEffort)
        }
      }
      return await forwardRoute(context, target, read.body, turnController, transportController, routeDeps)
    } catch (error) {
      // 回合没跑起来，档位不能留到下一轮。
      if (isChatStream) EFFORT_RELAY.forget(relayKey)
      const { status, payload } = errorPayloadOf(error)
      return context.json({ ok: false, error: payload }, status as 400)
    } finally {
      context.req.raw.signal.removeEventListener('abort', abortTransport)
      // 流式回合的取用发生在 SSE 生成器里（转发只负责把流交出去），这里提前取走
      // 会让思考档永远传不到 agent；只有确定不会跑 agent 的路径才清。
      if (!isChatStream) EFFORT_RELAY.take(relayKey)
    }
  })
}

/** 释放 rea 的活 agent（插件 dispose 时调用）。 */
export async function disposeRea(): Promise<void> {
  await disposeAgents()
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

/** 目录存在且可读；任何异常（不存在/无权限/超时）都按 false 处理。 */
async function directoryExists(path: string): Promise<boolean> {
  try {
    return await withTimeout(stat(path), STAT_TIMEOUT_MS).then(info => info.isDirectory())
  } catch {
    return false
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
    await Promise.all(candidates.map(async candidate => ((await directoryExists(candidate.path)) ? candidate : null)))
  ).filter((entry): entry is DriveEntry => entry !== null)

  const home = homedir()
  const desktops = [join(home, 'Desktop'), join(home, 'OneDrive', 'Desktop'), join(home, '桌面')]
  let desktop: DriveEntry | null = null
  for (const path of desktops) {
    if (await directoryExists(path)) {
      desktop = { name: '桌面', path, kind: 'desktop' }
      break
    }
  }
  return { drives, desktop }
}

const inspectDirectory = (dir: string): Promise<DirView> => inspectDir(dir)

