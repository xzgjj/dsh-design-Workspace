/**
 * 会话在场（presence）与停止哨兵（stop sentinel）。
 *
 * 每个桥进程在启动时写一份小文件、每 5s 覆盖心跳；宿主只读、只判活、只写
 * "请求结束"的哨兵文件。不做 `taskkill`：pid 复用、权限与进程归属都无法在
 * 不引入平台特定查询的前提下证明，误杀的代价远大于"请求后等它自己退"。
 */

import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { BridgeSessionState, BridgeSessionView, BridgeTransport } from '../../shared/bridge.js'
import { writeJsonAtomic, readJsonFile } from '../storage/atomic.js'

/** 心跳间隔与判失联阈值；三个数必须互相成比例，否则界面会闪 "stale"。 */
export const BEAT_INTERVAL_MS = 5000
const BEAT_TIMEOUT_MS = BEAT_INTERVAL_MS * 3

/** 落盘的在场记录。 */
export interface PresenceRecord {
  v: 1
  pid: number
  sessionId: string
  transport: BridgeTransport
  dataDir: string
  startedAt: number
  readyAt: number | null
  lastBeatAt: number
  calls: number
  lastTool: string | null
  epoch: string
}

function isAliveDefault(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM 表示进程存在但属于别的用户：按存活处理，避免把正在用的会话当残留删掉。
    return (error as { code?: string } | undefined)?.code === 'EPERM'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRecord(value: unknown): PresenceRecord | null {
  if (!isRecord(value)) return null
  if (typeof value.pid !== 'number' || !Number.isInteger(value.pid) || value.pid <= 0) return null
  if (typeof value.epoch !== 'string' || typeof value.dataDir !== 'string') return null
  return {
    v: 1,
    pid: value.pid,
    sessionId: typeof value.sessionId === 'string' ? value.sessionId : `mcp:${value.pid}`,
    transport: value.transport === 'stdio' ? 'stdio' : 'stdio',
    dataDir: value.dataDir,
    startedAt: typeof value.startedAt === 'number' ? value.startedAt : Date.now(),
    readyAt: typeof value.readyAt === 'number' ? value.readyAt : null,
    lastBeatAt: typeof value.lastBeatAt === 'number' ? value.lastBeatAt : 0,
    calls: typeof value.calls === 'number' ? value.calls : 0,
    lastTool: typeof value.lastTool === 'string' ? value.lastTool : null,
    epoch: value.epoch,
  }
}

/**
 * 在场存储。
 *
 * @param dir - `<dataDir>/bridge/sessions`。
 * @param deps - 时钟与判活可注入，便于单测不依赖真实进程。
 */
export class PresenceStore {
  constructor(
    private readonly dir: string,
    private readonly deps: { now?: () => number; isAlive?: (pid: number) => boolean } = {},
  ) {}

  /** 会话文件路径。 */
  fileFor(pid: number): string {
    return join(this.dir, `${pid}.json`)
  }

  /** 停止哨兵路径。 */
  stopFileFor(pid: number): string {
    return join(this.dir, `${pid}.stop`)
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private alive(pid: number): boolean {
    return (this.deps.isAlive ?? isAliveDefault)(pid)
  }

  /** 写入（或覆盖）一条在场记录。 */
  async write(record: PresenceRecord): Promise<void> {
    await writeJsonAtomic(this.fileFor(record.pid), record)
  }

  /**
   * 心跳：读旧值后合并补丁。
   *
   * @param pid - 进程 id。
   * @param patch - 只改 `readyAt / calls / lastTool / epoch` 一类字段。
   */
  async beat(pid: number, patch: Partial<PresenceRecord>): Promise<void> {
    const current = await readJsonFile<unknown>(this.fileFor(pid), null)
    const parsed = parseRecord(current)
    if (parsed === null) return
    await this.write({ ...parsed, ...patch, lastBeatAt: this.now() })
  }

  /** 进程退出时删除自身记录（尽力而为；失败由 list 的回收兜底）。 */
  async remove(pid: number): Promise<void> {
    await rm(this.fileFor(pid), { force: true })
  }

  /** 写停止哨兵；返回是否写入成功。 */
  async requestStop(pid: number): Promise<boolean> {
    if (!Number.isInteger(pid) || pid <= 0) return false
    await writeJsonAtomic(this.stopFileFor(pid), { requestedAt: this.now(), by: 'ui' })
    return true
  }

  /** 会话是否已被请求结束。 */
  async stopRequested(pid: number): Promise<boolean> {
    try {
      await readFile(this.stopFileFor(pid), 'utf8')
      return true
    } catch {
      return false
    }
  }

  /**
   * 列出会话并判态。
   *
   * @param epoch - 当前策略指纹。
   * @param dataDir - 当前数据目录；不一致的标记为 `foreign`，不计入连接数。
   * @param reap - 是否顺手删掉已死进程的记录。
   */
  async list(epoch: string, dataDir: string, reap = true): Promise<BridgeSessionView[]> {
    let names: string[] = []
    try {
      names = (await readdir(this.dir)).filter(name => /^\d+\.json$/.test(name))
    } catch {
      // 没有目录 = 没有会话。
      return []
    }
    const now = this.now()
    const views: BridgeSessionView[] = []
    for (const name of names) {
      const parsed = parseRecord(await readJsonFile<unknown>(join(this.dir, name), null))
      if (parsed === null) continue
      if (!this.alive(parsed.pid)) {
        if (reap) await this.remove(parsed.pid)
        continue
      }
      views.push(await this.viewOf(parsed, { epoch, dataDir, now }))
    }
    return views.sort((left, right) => left.startedAt - right.startedAt)
  }

  /** 单条记录 → 视图；状态优先级：foreign > stopping > starting > stale > lagging。 */
  private async viewOf(parsed: PresenceRecord, scope: { epoch: string; dataDir: string; now: number }): Promise<BridgeSessionView> {
    return {
      pid: parsed.pid,
      sessionId: parsed.sessionId,
      state: await this.stateOf(parsed, scope),
      transport: parsed.transport,
      startedAt: parsed.startedAt,
      lastBeatAt: parsed.lastBeatAt,
      calls: parsed.calls,
      lastTool: parsed.lastTool,
      epoch: parsed.epoch,
      dataDir: parsed.dataDir,
    }
  }

  /** 判定单条会话态；只读心跳、哨兵与 epoch，不改文件。 */
  private async stateOf(parsed: PresenceRecord, scope: { epoch: string; dataDir: string; now: number }): Promise<BridgeSessionState> {
    if (parsed.dataDir !== scope.dataDir) return 'foreign'
    if (await this.stopRequested(parsed.pid)) return 'stopping'
    if (parsed.readyAt === null) return 'starting'
    if (scope.now - parsed.lastBeatAt > BEAT_TIMEOUT_MS) return 'stale'
    return parsed.epoch !== scope.epoch ? 'lagging' : 'ready'
  }
}

/** 会话计数：只把 live 计为连接；stale/foreign 单列。 */
export function countSessions(views: readonly BridgeSessionView[]): { live: number; stale: number; foreign: number; lagging: number } {
  let live = 0
  let stale = 0
  let foreign = 0
  let lagging = 0
  for (const view of views) {
    if (view.state === 'foreign') {
      foreign += 1
      continue
    }
    if (view.state === 'stale' || view.state === 'stopping') {
      stale += 1
      continue
    }
    live += 1
    if (view.state === 'lagging' || view.state === 'starting') lagging += 1
  }
  return { live, stale, foreign, lagging }
}
