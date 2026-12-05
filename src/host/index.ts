/**
 * des-design 的 Host 半。
 *
 * P0：入口 + `/status`；P1 在同一 app 上追加工程、作品库、示例与资产路由。
 * 启动路径只注册路由、跑一次迁移与 GC，不 await 长任务。
 *
 * 每个请求先过 `request-trust.ts` 的浏览器信任栅栏；DSH 的 web server
 * 没有鉴权，栅栏是唯一入口防线。
 */

import pkg from '../../package.json' with { type: 'json' }
import { isAbsolute, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { API_PREFIX } from '../shared/api-paths.js'
import { createApp } from './app.js'
import { resolveConfig, resolveDshHome } from './config.js'
import { readStatusView } from './status.js'
import { registerApi } from './transport.js'
import type { WebRoute } from './transport.js'
import { gcDataDir } from './storage/gc.js'
import { migrateSources } from './services/migrate.js'
import { ProjectService } from './services/projects.js'
import { LibraryService } from './services/library.js'
import { registerProjectRoutes } from './routes/projects.js'
import { registerLibraryRoutes } from './routes/library.js'
import { registerMiscRoutes } from './routes/misc.js'
import { registerChatRoutes } from './routes/chat.js'
import { ChatService } from './services/chat.js'
import type { LlmLike } from './conversation/model-chat.js'
import type { AgentFactoryLike } from './host-seam.js'
import { createReaDeps, disposeRea, mountReaRoutes } from './conversation/rea-mount.js'
import { DESIGN_PERSONA, designFactory } from './conversation/design-agent.js'
import { isPptStationWorkspace } from './conversation/ppt-tools.js'
import { mountDesignSkills } from './conversation/design-skills.js'
import { readModelProviders, type LlmCatalogLike } from './conversation/model-catalog.js'
import { AnnotationService } from './services/annotations.js'
import { registerAnnotationRoutes } from './routes/annotations.js'
import { registerPageAssetRoutes } from './routes/page-assets.js'
import { DrawaiCanvasStore } from './services/drawai-canvas-store.js'
import { SettingsStore } from './services/settings-store.js'
import { registerSettingsRoutes } from './routes/settings.js'
import { MediaService } from './services/media.js'
import { registerMediaRoutes } from './routes/media.js'
import { BridgeService } from './bridge/service.js'
import { registerBridgeRoutes } from './routes/bridge.js'
import { registerDrawaiCanvasRoutes } from './routes/canvas-drawai.js'
import type { NativeDirectoryPicker } from './host-seam.js'
import { PRESET_ID, PRESET_TOOLS, PRESET_FILE, assertToolSurface, presetDefinition, presetOrder, readPresetRows, toolSurface, type PresetRegistryLike } from './conversation/preset.js'
import { createEngine, type EngineAdapter } from './adapters/engine.js'
import { createOfflineEngine } from './adapters/offline.js'
import { createWebEngine, inspectWebSkills } from './adapters/web.js'
import { registerEngineRoutes } from './routes/engine.js'
import { PptService } from './services/ppt.js'
import { registerPptRoutes } from './routes/ppt.js'
import { registerPpt01Routes } from './routes/ppt01.js'
import { LiveDeckService } from './services/live-deck.js'
import { ThemeStore } from './services/theme-store.js'
import { StationService } from './services/stations.js'
import { registerStationRoutes } from './routes/stations.js'
import { createMetrics, type Metrics } from './metrics.js'
import { registerMaintenanceRoutes } from './routes/maintenance.js'
import { registerTraceRoutes } from './routes/trace.js'
import { TraceStore } from './trace/store.js'
import { TraceRecorder } from './trace/recorder.js'
import { recoverDataDir } from './storage/recovery.js'

/** 未注入引擎时的占位实现：只服务状态探测，任何构建都按未接通报错。 */
const OFFLINE_ENGINE = createOfflineEngine('未注入 PPT 引擎')

/** 供契约/集成测试直接引用，避免测试去碰内部文件布局。 */
export { createApp } from './app.js'
export { isLoopbackHostname, isTrustedApiRequest, isTrustedWebRequest } from './request-trust.js'
export { resolveConfig, resolveDshHome } from './config.js'
export { DesDesignError, ERROR_STATUS, statusFor, toEnvelope } from './errors.js'
export { BODY_LIMIT_BYTES } from './transport.js'
export { readStatusView } from './status.js'
export { API_PREFIX, CONTRACT_VERSION, ERROR_CODES, OP_TYPES } from '../shared/contract.js'
export { applyOps } from '../shared/ops-apply.js'
export { validateOps } from '../shared/ops-validate.js'
export { ProjectService } from './services/projects.js'
export { LibraryService } from './services/library.js'
export { migrateSources } from './services/migrate.js'
export { gcDataDir } from './storage/gc.js'
export { recoverDataDir } from './storage/recovery.js'
export { readAsset, listExamples } from './services/assets.js'
export { MOTION_TABLE, resolveMotion, flipDelta, staggerDelay } from '../shared/motion.js'
export { ChatService } from './services/chat.js'
export { createEngine, findEngineRoot } from './adapters/engine.js'
export { createWebEngine, inspectWebSkills } from './adapters/web.js'
export { createPptAdapter } from './adapters/ppt-adapter.js'
export { createExportQueue } from './jobs/export-queue.js'
export { PAGE_STYLES, buildPageHtml, auditPage, resolvePageStyle } from '../shared/web-page.js'
export { PptService, buildFrames } from './services/ppt.js'
export { LiveDeckService } from './services/live-deck.js'
export { ThemeStore, normalizeTheme, type WorkspaceTheme, type ThemeInput } from './services/theme-store.js'
export { BRIDGE_JS } from './services/ppt-bridge-script.js'
export { StationService, checkPayload } from './services/stations.js'
export { validateStationPayload, emptyPayload } from '../shared/station-payload.js'
export { diffParagraphs, chooseSegment } from '../shared/station-diff.js'
export { runDesignChat, shouldPlan } from './conversation/model-chat.js'
export { invokeCore } from './bridge/invoke.js'
export { Limiter } from './bridge/kernel.js'
export { PRESET_ID, PRESET_TOOLS, PRESET_FILE, presetDefinition, presetOrder, readPresetRows, toolSurface, assertToolSurface, ensurePreset, DEFAULT_PRESET_ORDER } from './conversation/preset.js'
export { DESIGN_PERSONA }
export { readModelProviders } from './conversation/model-catalog.js'
export { mountDesignSkills, createDesignSkillProvider } from './conversation/design-skills.js'
export { EffortRelay } from './conversation/effort-relay.js'
export { DEFAULT_SETTINGS, normalizeSettings, cloneSettings } from '../shared/settings.js'
export type { PluginSettings } from '../shared/settings.js'
export { BridgeService } from './bridge/service.js'
export { BRIDGE_TOOLS, BRIDGE_TOOL_ID_PATTERN, validateArgs, isToolEffective, deriveBridgeState } from '../shared/bridge.js'
export { extractPlanBlock } from '../shared/deck-plan.js'
export { ensureThread, appendTurn, readHistory, newThreadId } from './conversation/thread-store.js'
export { importFile, IMPORT_LIMIT_BYTES } from './services/imports.js'
export { encodeEvent, errorEvent } from './routes/sse.js'
export { normalizeDeckPlan, PLAN_MAX_SLIDES } from '../shared/ppt-plan.js'
export { injectFrameBridge, frameUrl, frameHash, FRAME_BRIDGE_SRC } from '../shared/ppt-frame.js'
export { matchPick, pickOp, type FramePick, type PickMatch } from '../shared/ppt-pick.js'
export { reviewDeck, type ReviewIssue, type ReviewResult } from '../shared/ppt-review.js'
export { readChart, simulate, chartOp, dataSlides, type SimScenario } from '../shared/ppt-data.js'
export { artifactLine, EXPORT_FORMATS, formatLabel, formatOf, missingFormats, sizeLabel, type ExportFormat } from '../shared/ppt-export.js'
export { MIN_LAYOUT, ratioOf, stageBox, stageMaxWidthExpr, STAGE_HEIGHT_CAP_VH, type StageBox } from '../shared/ppt-stage.js'
export { runDeckJob, type DeckJobInput, type DeckJobResult } from './services/deck-job.js'
export { createProject, readProject, applyProjectOps, undoProject, restoreProject, recoverProject, listHistory } from './repository/project-repo.js'
export { writeDerived, readTextIfExists } from './storage/derived.js'
export { readJsonBody, readJsonBodyOr, MAX_BODY_BYTES } from './http.js'
export { FRAME_ID_PATTERN } from '../shared/frame-id.js'
export { STATIONS, isStationKind, stationOf, isPayloadKind } from '../shared/station-kind.js'
export { listIndex, upsertIndex, countIndex } from './repository/index-repo.js'
export { addLibraryItem, listLibrary, relinkLibraryItem } from './repository/library-repo.js'
export { isSafeRelativePath, resolveInside, ensureInside, safeFileName, projectPath } from './storage/paths.js'
export { projectFromTool, type ToolProject } from '../shared/tool-project.js'
export { LAYOUT_GROUPS, LAYOUT_OPTIONS, type LayoutOption } from '../shared/ppt-layouts.js'

/** apply 之前必须就绪的宿主服务。 */
export const inject = ['webServer']

interface HostContext {
  webServer?: { register(route: WebRoute): () => void }
  get(name: string): unknown
  effect?(callback: () => () => void): () => void
}

/** 基线能力；`chat` 只在宿主真的提供 `llm` 时才追加，避免"报了却不能聊"。 */
const CAPABILITIES = ['entry', 'status', 'projects', 'library', 'assets', 'examples', 'bridge'] as const

function capabilitiesOf(host: { get(name: string): unknown }): string[] {
  const base: string[] = [...CAPABILITIES]
  try {
    if (host.get('llm') !== undefined) base.push('chat')
  } catch {
    // 服务读取异常按"没有模型"处理：状态接口不能因此失败。
  }
  try {
    if (host.get('agents') !== undefined) base.push('agent')
  } catch {
    // 同上：没有 Agent 也只是少一条能力。
  }
  return base
}

/**
 * 装配带数据路由的 app（Host 与测试共用，避免两套挂载）。
 *
 * @param dataDir - 数据根。
 * @param status - 状态读取函数。
 * @param host - 宿主服务读取口（`llm`、`agentDefaultModel`、`skills`）；测试可省略。
 */
export function createDataApp(
  dataDir: string,
  status: () => Promise<import('../shared/contract.js').StatusView>,
  host: { get(name: string): unknown } = { get: () => undefined },
  engine: EngineAdapter = OFFLINE_ENGINE,
  metrics: Metrics = createMetrics(),
  trace?: TraceRecorder,
  options: { maxTokens?: number } = {},
) {
  const traceStore = trace?.storage ?? new TraceStore(join(dataDir, 'trace'))
  const recorder = trace ?? new TraceRecorder(traceStore)
  // 设置先建：工程服务要用它决定"新建工程落点"，不能等到路由注册时才读。
  const settings = new SettingsStore(dataDir)
  const projects = new ProjectService(dataDir, async () => (await settings.read()).saveRoot)
  const library = new LibraryService(dataDir)
  const model = {
    llm: host.get('llm') as LlmLike | undefined,
    ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
    selection: (): { provider: string; model: string } | null => {
      try {
        const service = host.get('agentDefaultModel') as { currentSelection?: () => { provider: string; model: string } | null } | undefined
        return service?.currentSelection?.() ?? null
      } catch {
        // 默认模型服务可选；读不到就是"未配置模型"，由 NO_MODEL 错误码表达。
        return null
      }
    },
  }
  // Agent 桥：宿主没有 `agents` 时返回 undefined，对话层自动退回裸模型（旧行为不变）。
  // 对话工作台的宿主依赖：失败/缺席都在 rea-mount 里降级，不阻断设计域路由。
  const agentFactory = host.get('agents') as AgentFactoryLike | undefined
  // 网页工具晚于对话装配：用延迟引用拿到同一次 createDataApp 里的 StationService。
  let stations: StationService | undefined
  // 演示文稿工具同理：对话先装配，服务在下面才创建。
  let stationPpt: PptService | undefined
  const reaDeps = createReaDeps({
    dataDir,
    ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
    llm: model.llm,
    selection: model.selection,
    agents: agentFactory === undefined
      ? undefined
      : designFactory(
        agentFactory,
        host.get('agentPresets') as PresetRegistryLike | undefined,
        cwd => stations === undefined ? null : { dataDir, station: stations, projectDir: cwd },
        cwd => stations === undefined ? null : { dataDir, station: stations, projectDir: cwd },
        cwd => (stationPpt === undefined || !isPptStationWorkspace(dataDir, cwd)) ? null : { ppt: stationPpt, projectDir: cwd },
      ),
    subagents: host.get('subagents'),
    directoryPicker: host.get('directoryPicker') as NativeDirectoryPicker | undefined,
    providers: () => readModelProviders(host.get('llm') as LlmCatalogLike | undefined),
    trace: recorder,
  })
  const chat = new ChatService({
    dataDir,
    model,
    host,
    trace: recorder,
    cwdOf: async conversationId => {
      try {
        const view = await reaDeps.history.read(conversationId)
        return view.workspace !== '' && isAbsolute(view.workspace) ? view.workspace : undefined
      } catch {
        // 会话不存在或历史读取失败：技能目录退回全局层，不阻断 `/skills`。
        return undefined
      }
    },
  })
  const exportDefaultDir = async (): Promise<string> => (await settings.read()).exporting.outputDir
  const ppt = new PptService(dataDir, engine, recorder, exportDefaultDir)
  stationPpt = ppt
  // 融合工作台要改完就能看见画面：实时稿面按 revision 现场构建；自定义风格只存工作区。
  const liveDeck = new LiveDeckService(dataDir, engine)
  const themeStore = new ThemeStore(dataDir)
  const pageEngine = createWebEngine()
  stations = new StationService(dataDir, pageEngine, recorder, exportDefaultDir)
  const annotations = new AnnotationService(dataDir)
  const drawaiCanvas = new DrawaiCanvasStore(dataDir)
  const media = new MediaService(settings, dataDir)
  // 模型调用桥：与 MCP / CLI 共用一套内核；入口路径按产物布局推导（lib/host/.. = lib/bridge.js）。
  const bridge = new BridgeService({
    dataDir,
    version: pkg.version,
    settings,
    projects,
    ppt,
    stations,
    status,
    engine: { ok: false, reason: '尚未探测引擎' },
    entryPath: join(dirname(fileURLToPath(import.meta.url)), '..', 'bridge.js'),
  })
  // 引擎可用性只影响"依赖提示"，不影响可调用性；启动后探测一次回填，失败即按未接通展示。
  void status()
    .then(view => bridge.setEngine({ ok: view.engine.ok, reason: view.engine.ok ? null : 'PPT 引擎未接通' }))
    .catch(() => undefined)
  return createApp({
    status,
    onError: error => metrics.recordError(typeof (error as { code?: unknown }).code === 'string' ? String((error as { code?: unknown }).code) : 'INTERNAL'),
    attach: instance => {
      registerProjectRoutes(instance, projects)
      registerLibraryRoutes(instance, library)
      registerMiscRoutes(instance, dataDir)
      registerChatRoutes(instance, chat, dataDir)
      registerPptRoutes(instance, ppt)
      registerPpt01Routes(instance, liveDeck, themeStore)
      registerStationRoutes(instance, stations)
      registerAnnotationRoutes(instance, annotations)
      registerPageAssetRoutes(instance, dataDir)
      // 画布工位只保留 drawai 引擎；旧 Excalidraw 画布（P8）已下线，端点不再注册。
      registerDrawaiCanvasRoutes(instance, drawaiCanvas, () => host.get('directoryPicker') as NativeDirectoryPicker | undefined, recorder)
      registerSettingsRoutes(instance, settings)
  registerMediaRoutes(instance, media)
      registerBridgeRoutes(instance, bridge)
      registerEngineRoutes(instance, { pptStyles: () => ppt.styles(), webSkills: () => inspectWebSkills() })
      registerMaintenanceRoutes(instance, dataDir, metrics)
      registerTraceRoutes(instance, traceStore)
      mountReaRoutes(instance, reaDeps)
    },
  })
}

function hostSkillsAvailable(ctx: HostContext): boolean {
  try {
    const service = ctx.get('skills') as { list?: unknown } | undefined
    return service !== undefined && typeof service.list === 'function'
  } catch {
    return false
  }
}

/**
 * 插件激活入口。
 *
 * @param ctx - 宿主上下文（`inject` 保证 webServer 已就绪）。
 * @param rawConfig - Loader 行的 config。
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const host = { get: (name: string): unknown => ctx.get(name) }
  // 技能白名单走只读 provider，不改 profile：设计技能从原目录登记进来。
  const disposeSkills = mountDesignSkills(host)
  const metrics = createMetrics()
  const engine = hostSkillsAvailable(ctx) ? createEngine() : OFFLINE_ENGINE
  const status = async (): Promise<import('../shared/contract.js').StatusView> => {
    const probe = await engine.probe()
    const view = await readStatusView({
      services: host,
      dataDir: config.dataDir,
      capabilities: capabilitiesOf(host),
      packageVersion: pkg.version,
    })
    return { ...view, engine: { ok: probe.ok, root: probe.root, packageVersion: probe.packageVersion, capabilities: probe.capabilities }, runtime: metrics.snapshot() }
  }
  const app = createDataApp(config.dataDir, status, host, engine, metrics, new TraceRecorder(new TraceStore(join(config.dataDir, 'trace')), { enabled: config.trace }), { maxTokens: config.maxTokens })
  const dispose = registerApi(ctx, {
    prefix: API_PREFIX,
    handler: async request => app.fetch(request),
  })

  ctx.effect?.(() => () => {
    disposeSkills()
    dispose()
    void disposeRea()
  })

  const dshHome = resolveDshHome()
  void recoverDataDir(config.dataDir)
    .then(report => metrics.recordRecovery(report.indexed))
    .catch(error => console.error('[des-design] 启动恢复失败:', error))
  void migrateSources(config.dataDir, dshHome)
    .then(report => {
      if (report.entries.length > 0) console.info(`[des-design] 迁移 ${report.success}/${report.skipped}/${report.failed}`) // ci-allow
    })
    .catch(error => console.error('[des-design] 迁移失败:', error))
  void gcDataDir(config.dataDir)
    .then(report => metrics.recordGc(report.bytesFreed))
    .catch(error => console.error('[des-design] GC 失败:', error))

  console.info(`[des-design] 已激活，数据目录 ${config.dataDir}`) // ci-allow
}

