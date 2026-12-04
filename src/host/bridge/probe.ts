/**
 * 本地自检（probe）：设置可回读、目录可写、能力目录完整、CLI 入口存在、Node 达标。
 *
 * 五项全是本机动作，不发外部请求；每项独立判定，失败只报原因，
 * 不抛异常——"自检失败"本身是界面要显示的一种状态，不是错误。
 */

import { existsSync } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { BRIDGE_TOOLS, findBridgeTool, validateArgs, type BridgeProbeView, type ProbeChecks } from '../../shared/bridge.js'
import type { PluginSettings } from '../../shared/settings.js'
import type { Executor } from './catalog.js'

export interface ProbeDeps {
  dataDir: string
  entryPath: string
  settings(): Promise<PluginSettings>
  executors: Map<string, Executor>
  nodeVersion?: string
}

interface Step {
  ok: boolean
  reason: string | null
}

/** 设置可回读，且 allow 里没有已下线的工具 id。 */
async function settingsStep(deps: ProbeDeps): Promise<Step> {
  try {
    const settings = await deps.settings()
    const known = Object.keys(settings.bridge.allow).every(id => findBridgeTool(id) !== undefined)
    return known ? { ok: true, reason: null } : { ok: false, reason: '设置里有未知工具 id' }
  } catch {
    return { ok: false, reason: '设置文件无法读取' }
  }
}

/** 能力目录：每个示例都能过自己的 schema，摘要不超长，执行器数量对齐。 */
function catalogStep(deps: ProbeDeps): Step {
  for (const tool of BRIDGE_TOOLS) {
    const checked = validateArgs(tool.inputSchema, tool.example)
    if (!checked.ok) return { ok: false, reason: `能力 ${tool.id} 的 schema 或示例不合法（${checked.issue.path}）` }
    if (tool.summary.length > 120) return { ok: false, reason: `能力 ${tool.id} 的摘要超过 120 字` }
  }
  if (BRIDGE_TOOLS.length !== deps.executors.size) {
    return { ok: false, reason: `能力目录 ${BRIDGE_TOOLS.length} 项与执行器 ${deps.executors.size} 项不一致` }
  }
  return { ok: true, reason: null }
}

/** 数据目录可写：写一个临时文件再删，失败即视为不可用。 */
async function dataDirStep(deps: ProbeDeps): Promise<Step> {
  try {
    await mkdir(deps.dataDir, { recursive: true })
    const probeFile = join(deps.dataDir, '.bridge-probe.tmp')
    await writeFile(probeFile, 'ok', 'utf8')
    await rm(probeFile, { force: true })
    return { ok: true, reason: null }
  } catch {
    return { ok: false, reason: `数据目录不可写：${deps.dataDir}` }
  }
}

/**
 * 跑五项自检。
 *
 * @param deps - 数据目录、入口路径、设置读取与执行器表。
 */
export async function runProbe(deps: ProbeDeps): Promise<BridgeProbeView> {
  const settings = await settingsStep(deps)
  const catalog = catalogStep(deps)
  const dataDir = await dataDirStep(deps)
  const cliOk = deps.entryPath !== '' && existsSync(deps.entryPath)
  const nodeVersion = deps.nodeVersion ?? process.versions.node
  const nodeOk = Number(nodeVersion.split('.')[0] ?? 0) >= 20
  const reasons = [
    settings.reason, catalog.reason, dataDir.reason,
    cliOk ? null : `CLI 入口不存在：${deps.entryPath || '(未提供)'}`,
    nodeOk ? null : `Node 版本过低：${nodeVersion}`,
  ].filter((item): item is string => item !== null)
  const checks: ProbeChecks = {
    settings: settings.ok,
    catalog: catalog.ok,
    dataDir: dataDir.ok,
    cli: cliOk,
    node: nodeOk,
    nodeVersion,
    libraryEntry: cliOk ? deps.entryPath : null,
  }
  return {
    ok: settings.ok && catalog.ok && dataDir.ok && cliOk && nodeOk,
    checks,
    reason: reasons[0] ?? null,
  }
}
