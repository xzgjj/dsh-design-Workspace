/**
 * `StatusView` 装配。
 *
 * 三条降级规则（SPEC-P0 G4）：
 * 1. `agentDefaultModel` 缺失或抛错 → `model.current = null`；
 * 2. `agents` 缺失 → `agent.available = false`；
 * 3. `skills` 缺失 → 五项全 false；
 * 4. 磁盘读不到 → `disk.freeBytes = null`。
 * 任何一条都不得让 `/status` 变成 500。
 */

import {
  ADAPTER_VERSION,
  CONTRACT_VERSION,
  type EngineStatus,
  type ModelSelection,
  type SkillsStatus,
  type StatusView,
} from '../shared/contract.js'
import { readFreeBytes } from './disk.js'

/** 只读宿主服务的窄接口，避免把整个 ctx 类型带进状态层。 */
export interface StatusServiceHost {
  get(name: string): unknown
}

export interface StatusInput {
  services: StatusServiceHost
  dataDir: string
  /** 真正接通的能力；由装配层按阶段生成，状态层不猜。 */
  capabilities: readonly string[]
  packageVersion: string
}

interface DefaultModelLike {
  currentSelection(): ModelSelection | null
}

interface SkillsLike {
  /** 宿主的 `list()` 是异步的（`@deepseek-ai/dsh-skill` 0.2.1+ 返回 Promise）。 */
  list(): unknown
}

function isSelection(value: unknown): value is ModelSelection {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ModelSelection).provider === 'string' &&
    typeof (value as ModelSelection).model === 'string'
  )
}

function readModel(services: StatusServiceHost): ModelSelection | null {
  try {
    const service = services.get('agentDefaultModel') as DefaultModelLike | undefined
    const selection = service?.currentSelection()
    return isSelection(selection) ? selection : null
  } catch {
    // 默认模型服务可选：读不到就是"未配置"，不能让状态接口失败。
    return null
  }
}

function skillNameOf(item: unknown): string {
  if (typeof item === 'string') return item.toLowerCase()
  if (typeof item !== 'object' || item === null) return ''
  const row = item as { name?: unknown; id?: unknown }
  return String(row.name ?? row.id ?? '').toLowerCase()
}

/**
 * 读技能摘要；宿主的 `list()` 可能是异步的，也必须容忍非数组返回。
 *
 * 这两条都按"没有装技能"降级——`/status` 是左栏图标的探活口，
 * 它一旦 500，心跳会在 3 s 内把入口撤掉，页面看起来就是"图标没出现"。
 */
async function listSkills(services: StatusServiceHost): Promise<unknown[]> {
  try {
    const service = services.get('skills') as SkillsLike | undefined
    if (!service || typeof service.list !== 'function') return []
    const value = await service.list()
    return Array.isArray(value) ? value : []
  } catch {
    // 技能服务可选：读失败等价于"没有装技能"，页面据此显示灰条。
    return []
  }
}

async function skillNames(services: StatusServiceHost): Promise<string[]> {
  return (await listSkills(services)).map(skillNameOf)
}

function readSkills(names: string[]): SkillsStatus {
  const has = (key: string): boolean => names.some(name => name.includes(key))
  return {
    ppt: has('ppt'),
    page: has('page'),
    card: has('card'),
    humanizer: has('humanizer') || has('de-ai'),
    voice: has('voice'),
  }
}

function readEngine(): EngineStatus {
  // P1 还没有接引擎；P3 由适配层探测后填入，绝不允许先报 ok。
  return { ok: false, root: null, packageVersion: null, capabilities: {} }
}

/**
 * 装配状态视图（异步只因磁盘探测）。
 *
 * @param input - 服务、数据目录、能力表与包版本。
 * @returns 冻结字段名的 `StatusView`。
 */
export async function readStatusView(input: StatusInput): Promise<StatusView> {
  const model = readModel(input.services)
  const names = await skillNames(input.services)
  return {
    app: 'des-design',
    packageVersion: input.packageVersion,
    contractVersion: CONTRACT_VERSION,
    adapterVersion: ADAPTER_VERSION,
    engine: readEngine(),
    agent: { available: input.services.get('agents') !== undefined },
    model: { current: model },
    skills: readSkills(names),
    queue: { running: 0, queued: 0 },
    disk: { freeBytes: await readFreeBytes(input.dataDir) },
    capabilities: [...input.capabilities],
  }
}
