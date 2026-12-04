/**
 * 桥内核（BridgeService）：三条传输共用的一份实现。
 *
 * 职责只有四件：读策略、校验、限流计时、写记录。业务在 catalog，
 * 协议在 adapters —— 这里一旦开始解析 HTTP 或拼 MCP 帧，就说明分层塌了。
 */

import { rm } from 'node:fs/promises'
import { join } from 'node:path'

import {
  BRIDGE_TOOLS,
  deriveBridgeState,
  isToolEffective,
  toMcpTools,
  type BridgeCallView,
  type BridgeProbeView,
  type BridgeSnippetView,
  type BridgeToolsPayload,
  type BridgeToolView,
  type BridgeView,
  type ProbeChecks,
} from '../../shared/bridge.js'
import type { StatusView } from '../../shared/contract.js'
import type { PluginSettings } from '../../shared/settings.js'
import { BRIDGE_LIMITS } from '../../shared/settings.js'
import { DesDesignError } from '../errors.js'
import type { SettingsStore } from '../services/settings-store.js'
import type { ProjectService } from '../services/projects.js'
import type { PptService } from '../services/ppt.js'
import type { StationService } from '../services/stations.js'
import { createExecutors, type BridgeSummary, type Executor } from './catalog.js'
import { bridgeEpoch } from './epoch.js'
import { invokeCore, type InvokeRequest } from './invoke.js'
import { isRecord, Limiter } from './kernel.js'
import { BridgeLog } from './log.js'
import { BEAT_INTERVAL_MS, PresenceStore, countSessions } from './presence.js'
import { runProbe } from './probe.js'
import { buildSnippet } from './snippet.js'

export type { InvokeRequest } from './invoke.js'

export interface BridgeDeps {
  dataDir: string
  version: string
  settings: SettingsStore
  projects: ProjectService
  ppt: PptService
  stations: StationService
  status: () => Promise<StatusView>
  engine?: { ok: boolean; reason: string | null }
  now?: () => number
  isAlive?: (pid: number) => boolean
  nodePath?: string
  entryPath?: string
}

/**
 * 桥服务：唯一可被三条传输调用的事实源。
 */
export class BridgeService {
  private readonly presence: PresenceStore
  private readonly log: BridgeLog
  private readonly executors: Map<string, Executor>
  private readonly readLimiter = new Limiter(4)
  private readonly writeLimiter = new Limiter(1)
  private lastChecks: ProbeChecks | null = null
  /** 引擎探测结果：启动后异步更新；默认"尚未探测"而不是假装可用。 */
  private readonly engineStatus: { ok: boolean; reason: string | null }

  constructor(private readonly deps: BridgeDeps) {
    this.presence = new PresenceStore(join(deps.dataDir, 'bridge', 'sessions'), {
      ...(deps.now === undefined ? {} : { now: deps.now }),
      ...(deps.isAlive === undefined ? {} : { isAlive: deps.isAlive }),
    })
    this.log = new BridgeLog(join(deps.dataDir, 'bridge', 'calls'))
    this.engineStatus = deps.engine === undefined ? { ok: false, reason: '尚未探测引擎' } : { ...deps.engine }
    this.executors = createExecutors({
      dataDir: deps.dataDir,
      version: deps.version,
      projects: deps.projects,
      ppt: deps.ppt,
      stations: deps.stations,
      status: deps.status,
      summary: () => this.summary(),
      engine: this.engineStatus,
    })
  }

  /** 更新引擎探测结果（装配层在 status 探测后回填）。 */
  setEngine(next: { ok: boolean; reason: string | null }): void {
    this.engineStatus.ok = next.ok
    this.engineStatus.reason = next.reason
  }

  /** 数据目录（MCP 适配器监听设置文件要用，避免为拿路径去跑一次 view）。 */
  get dataDir(): string {
    return this.deps.dataDir
  }

  /** 打包版本（`serverInfo.version` 用）。 */
  get version(): string {
    return this.deps.version
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private get nodePath(): string {
    return this.deps.nodePath ?? process.execPath
  }

  private get entryPath(): string {
    return this.deps.entryPath ?? process.argv[1] ?? ''
  }

  /** 读设置（每次读文件：开关与白名单必须以磁盘为准，不吃内存缓存）。 */
  async settings(): Promise<PluginSettings> {
    return this.deps.settings.read()
  }

  /** 当前策略指纹。 */
  async epoch(): Promise<string> {
    return bridgeEpoch((await this.settings()).bridge)
  }

  /** 自检通过的判定：三项本地条件全绿才算"没坏"，其余只作提示。 */
  private get probeHealthy(): boolean {
    return this.lastChecks !== null && this.lastChecks.settings && this.lastChecks.catalog && this.lastChecks.dataDir
  }

  /** 桥自身状态摘要：`info` 工具与界面共用，不递归调用 `view()`。 */
  async summary(): Promise<BridgeSummary> {
    const settings = await this.settings()
    const epoch = bridgeEpoch(settings.bridge)
    const counts = countSessions(await this.presence.list(epoch, this.deps.dataDir, false))
    return {
      enabled: settings.bridge.enabled,
      epoch,
      state: deriveBridgeState({
        enabled: settings.bridge.enabled,
        probeOk: this.lastChecks === null ? null : this.probeHealthy,
        live: counts.live,
        lagging: counts.lagging,
      }),
      tools: this.toolViews(settings).filter(tool => tool.effective).length,
      limits: { timeoutMs: settings.bridge.timeoutMs, maxResultBytes: settings.bridge.maxResultBytes },
    }
  }

  /** 界面视图。 */
  async view(): Promise<BridgeView> {
    const settings = await this.settings()
    const epoch = bridgeEpoch(settings.bridge)
    const counts = countSessions(await this.presence.list(epoch, this.deps.dataDir, true))
    return {
      enabled: settings.bridge.enabled,
      transport: settings.bridge.transport,
      epoch,
      state: deriveBridgeState({
        enabled: settings.bridge.enabled,
        probeOk: this.lastChecks === null ? null : this.probeHealthy,
        live: counts.live,
        lagging: counts.lagging,
      }),
      sessions: { live: counts.live, stale: counts.stale, foreign: counts.foreign },
      tools: this.toolViews(settings),
      limits: {
        timeoutMs: settings.bridge.timeoutMs,
        maxResultBytes: settings.bridge.maxResultBytes,
        logDays: settings.bridge.logDays,
        idleExitMinutes: settings.bridge.idleExitMinutes,
      },
      lastCall: (await this.log.read(1)).items[0] ?? null,
      dataDir: this.deps.dataDir,
      checks: this.lastChecks,
    }
  }

  /** 片段合并：只收 `bridge` 组，未知键由归一化丢弃。 */
  async patch(body: unknown): Promise<BridgeView> {
    if (!isRecord(body)) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
    await this.deps.settings.patch({ bridge: body })
    return this.view()
  }

  /** 模型视角：`mcp` 与 `tools/list` 的 result 逐字相同。 */
  async toolsPayload(): Promise<BridgeToolsPayload> {
    const settings = await this.settings()
    const effective = BRIDGE_TOOLS.filter(tool =>
      isToolEffective(tool.id, tool.risk, settings.bridge.allow, settings.bridge.allowWrite, settings.bridge.enabled))
    return { mcp: { tools: toMcpTools(effective) }, catalog: this.toolViews(settings) }
  }

  /** 能力列表视图；依赖缺失只作提示，不改变可调用性。 */
  toolViews(settings: PluginSettings): BridgeToolView[] {
    return BRIDGE_TOOLS.map(tool => ({
      id: tool.id,
      title: tool.title,
      summary: tool.summary,
      risk: tool.risk,
      allowed: settings.bridge.allow[tool.id] === true,
      effective: isToolEffective(tool.id, tool.risk, settings.bridge.allow, settings.bridge.allowWrite, settings.bridge.enabled),
      timeoutMs: Math.min(tool.timeoutMs, settings.bridge.timeoutMs),
      dependency: tool.id === 'des_design_styles_list' && !this.engineStatus.ok ? (this.engineStatus.reason ?? 'PPT 引擎未接通') : null,
    }))
  }

  /**
   * 调用一次能力。
   *
   * @param request - 工具 id、参数、可选确认位与会话标识。
   * @returns 统一结果；失败也是结果（不抛），便于三条传输各自翻译。
   */
  async invoke(request: InvokeRequest) {
    return await invokeCore({
      now: () => this.now(),
      version: this.deps.version,
      settings: () => this.settings(),
      executors: this.executors,
      readLimiter: this.readLimiter,
      writeLimiter: this.writeLimiter,
      log: entry => this.appendQuietly(entry),
      note: (sessionId, tool) => this.noteCall(sessionId, tool),
    }, request)
  }

  private async appendQuietly(entry: BridgeCallView): Promise<void> {
    try {
      await this.log.append(entry)
    } catch {
      // 记录失败只影响可观测性，不影响调用结果；不能让一次磁盘抖动把成功变失败。
    }
  }

  /** 会话计数自增；`ui` 会话没有 pid，跳过。 */
  private async noteCall(sessionId: string, tool: string): Promise<void> {
    const pid = Number(sessionId.startsWith('mcp:') ? sessionId.slice(4) : 0)
    if (!Number.isInteger(pid) || pid <= 0) return
    const epoch = await this.epoch()
    const current = await this.presence.list(epoch, this.deps.dataDir, false).then(items => items.find(item => item.pid === pid))
    await this.presence.beat(pid, { calls: (current?.calls ?? 0) + 1, lastTool: tool, epoch })
  }

  // —— 会话生命周期（由 MCP 适配器与 CLI serve 调用）——

  /** 进程启动：先写一条 `readyAt:null`，让界面能看到"握手中"。 */
  async beginSession(pid: number, epoch: string): Promise<void> {
    const now = this.now()
    await this.presence.write({
      v: 1,
      pid,
      sessionId: `mcp:${pid}`,
      transport: 'stdio',
      dataDir: this.deps.dataDir,
      startedAt: now,
      readyAt: null,
      lastBeatAt: now,
      calls: 0,
      lastTool: null,
      epoch,
    })
  }

  /** 握手完成。 */
  async readySession(pid: number, epoch: string): Promise<void> {
    await this.presence.beat(pid, { readyAt: this.now(), epoch })
  }

  /** 心跳；顺带刷新 epoch。 */
  async beatSession(pid: number, epoch: string): Promise<void> {
    await this.presence.beat(pid, { epoch })
  }

  /** 退出：删记录，顺带清掉停止哨兵。 */
  async endSession(pid: number): Promise<void> {
    await this.presence.remove(pid)
    await rm(this.presence.stopFileFor(pid), { force: true }).catch(() => undefined)
  }

  /** 是否被请求结束（会话每 2s 自查一次）。 */
  async stopRequested(pid: number): Promise<boolean> {
    return this.presence.stopRequested(pid)
  }

  /** 会话列表。 */
  async sessions() {
    return this.presence.list(await this.epoch(), this.deps.dataDir, true)
  }

  /** 请求结束某个会话（只写哨兵，不杀进程）。 */
  async stop(pid: number): Promise<{ requested: boolean }> {
    if (!Number.isInteger(pid) || pid <= 0) throw new DesDesignError('BAD_REQUEST', 'pid 不合法')
    const sessions = await this.sessions()
    if (!sessions.some(item => item.pid === pid)) throw new DesDesignError('NOT_FOUND', '没有这个会话')
    await this.presence.requestStop(pid)
    return { requested: true }
  }

  /** 最近调用记录。 */
  async calls(limit = 50): Promise<{ items: BridgeCallView[]; total: number }> {
    return this.log.read(limit)
  }

  /** 清空记录（界面需二次确认）。 */
  async clearCalls(): Promise<{ removed: number }> {
    return this.log.clear()
  }

  /** 修剪记录：启动时跑一次，避免长年累积。 */
  async pruneCalls(days: number): Promise<{ removed: number; bytesFreed: number }> {
    return this.log.prune(days)
  }

  /** 接入片段。 */
  snippet(): BridgeSnippetView {
    return buildSnippet({ node: this.nodePath, entry: this.entryPath, dataDir: this.deps.dataDir })
  }

  /** 上次自检结果；未自检为 null。 */
  checks(): ProbeChecks | null {
    return this.lastChecks
  }

  /** 本地自检：五项，不发外部请求；结果缓存给 `view()` 用。 */
  async probe(): Promise<BridgeProbeView> {
    const result = await runProbe({
      dataDir: this.deps.dataDir,
      entryPath: this.entryPath,
      settings: () => this.settings(),
      executors: this.executors,
    })
    this.lastChecks = result.checks
    return result
  }
}

export { BRIDGE_LIMITS, BEAT_INTERVAL_MS }
