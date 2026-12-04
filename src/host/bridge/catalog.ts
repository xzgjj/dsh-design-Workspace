/**
 * 能力执行器（catalog）。
 *
 * 一个 id 一段实现，只转调既有 service / repository：桥不重新实现业务，
 * 因此"界面能做的"与"模型能做的"永远走同一条路径，不会出现两份逻辑。
 */

import type { ProjectMeta, StatusView } from '../../shared/contract.js'
import { BRIDGE_TOOLS, type BridgeState } from '../../shared/bridge.js'
import { DesDesignError } from '../errors.js'
import type { ProjectService } from '../services/projects.js'
import type { PptService } from '../services/ppt.js'
import type { StationService } from '../services/stations.js'

export interface ExecutorContext {
  sessionId: string
  signal: AbortSignal
}

export type Executor = (args: Record<string, unknown>, ctx: ExecutorContext) => Promise<unknown>

/** 桥自身状态的窄视图；由 `BridgeService` 提供，避免 catalog 反向依赖 service。 */
export interface BridgeSummary {
  enabled: boolean
  epoch: string
  state: BridgeState
  tools: number
  limits: { timeoutMs: number; maxResultBytes: number }
}

export interface ExecutorDeps {
  dataDir: string
  version: string
  projects: ProjectService
  ppt: PptService
  stations: StationService
  status: () => Promise<StatusView>
  summary: () => Promise<BridgeSummary>
  engine: { ok: boolean; reason: string | null }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback
}

/** 可中止的等待：超时由内核计时器触发，这里只负责及时收手。 */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(signal.reason instanceof Error ? signal.reason : new DesDesignError('BRIDGE_TIMEOUT', '已中止'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** `des_design_info`：只读自述；读不到的项给 null/false，不抛。 */
function infoOf(deps: ExecutorDeps): Executor {
  return async () => {
    const status = await deps.status()
    const summary = await deps.summary()
    return {
      packageVersion: deps.version,
      contractVersion: status.contractVersion,
      dataDir: deps.dataDir,
      capabilities: status.capabilities,
      engine: { ok: deps.engine.ok, reason: deps.engine.ok ? null : deps.engine.reason },
      agent: status.agent,
      model: status.model,
      bridge: summary,
    }
  }
}

/** `des_design_echo`：连通性回显，延时上限 2s 且可被取消。 */
function echoOf(): Executor {
  return async (args, ctx) => {
    const delayMs = Math.min(Math.max(numberOr(args.delayMs, 0), 0), 2000)
    const startedAt = Date.now()
    await sleep(delayMs, ctx.signal)
    return {
      echo: typeof args.message === 'string' ? args.message : 'ping',
      ...(args.payload === undefined ? {} : { payload: args.payload }),
      receivedAt: startedAt,
      sessionId: ctx.sessionId,
      delayedMs: Date.now() - startedAt,
    }
  }
}

/** `des_design_projects_list`：limit 收敛到 1..200，游标原样透传。 */
function listOf(deps: ExecutorDeps): Executor {
  return async args => {
    const limit = Math.min(Math.max(numberOr(args.limit, 20), 1), 200)
    const query: Record<string, string> = { limit: String(limit) }
    if (typeof args.cursor === 'string' && args.cursor !== '') query.cursor = args.cursor
    return deps.projects.list(query)
  }
}

/** `des_design_project_get`：只回 meta，不把 deck 全量吐给模型。 */
function getOf(deps: ExecutorDeps): Executor {
  return async args => {
    const id = String(args.id ?? '')
    const project = (await deps.projects.get(id, 'meta')) as { meta: ProjectMeta }
    return { meta: project.meta }
  }
}

/** `des_design_project_create`：PPT 需带最小 deck，其它类型由服务层给空载荷。 */
function createOf(deps: ExecutorDeps): Executor {
  return async args => {
    const kind = String(args.kind ?? '')
    const title = String(args.title ?? '')
    const aspect = typeof args.aspect === 'string' ? args.aspect : undefined
    const body: Record<string, unknown> = { kind, title, source: 'blank' }
    if (kind === 'ppt') {
      body.deck = {
        title,
        language: 'zh-CN',
        theme: 'default',
        slides: [{ id: 's1', layout: 'cover', title }],
        ...(aspect === undefined ? {} : { aspect }),
      }
    }
    const created = (await deps.projects.create(body)) as { meta: ProjectMeta }
    return {
      id: created.meta.id,
      revision: created.meta.revision,
      kind: created.meta.kind,
      title: created.meta.title,
      aspect: created.meta.aspect,
      createdAt: created.meta.createdAt,
    }
  }
}

/** `des_design_project_export`：PPT 走引擎产物，其余走工位导出。 */
function exportOf(deps: ExecutorDeps): Executor {
  return async (args, ctx) => {
    const id = String(args.id ?? '')
    const dest = typeof args.dest === 'string' && args.dest.trim() !== '' ? args.dest.trim() : undefined
    const meta = (await deps.projects.get(id, 'meta')) as { meta: ProjectMeta }
    if (meta.meta.kind === 'ppt') return deps.ppt.exportDeck(id, ctx.signal, dest)
    return deps.stations.exportStation(id, dest)
  }
}

/** 目录与执行器必须一一对应：漏一个就会在运行时变成"没有这个能力"。 */
function assertComplete(executors: Map<string, Executor>): void {
  const missing = BRIDGE_TOOLS.filter(tool => !executors.has(tool.id)).map(tool => tool.id)
  if (missing.length > 0) throw new DesDesignError('INTERNAL', `桥能力缺少执行器：${missing.join(', ')}`)
}

/**
 * 造执行器表。
 *
 * @param deps - 业务服务与桥状态读取口；测试可传替身。
 */
export function createExecutors(deps: ExecutorDeps): Map<string, Executor> {
  const executors = new Map<string, Executor>([
    ['des_design_info', infoOf(deps)],
    ['des_design_echo', echoOf()],
    ['des_design_projects_list', listOf(deps)],
    ['des_design_project_get', getOf(deps)],
    ['des_design_styles_list', async () => deps.ppt.styles()],
    ['des_design_project_create', createOf(deps)],
    ['des_design_project_export', exportOf(deps)],
  ])
  assertComplete(executors)
  return executors
}
