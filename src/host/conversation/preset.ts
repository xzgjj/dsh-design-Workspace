/**
 * des-design 专用的 agent preset（S0）。
 *
 * 三件事都在这一处定死，避免三份清单漂移：
 * 1. `~/.dsh/.agent-presets/des-design/agent.cordis.yml` 是给人看的声明文件；
 * 2. 本文件 `PRESET_ROWS` 是运行时真正挂载的组合（registry 只认声明行，不扫目录）；
 * 3. 单测解析 YAML 的 `id` / `name` 与 `PRESET_ROWS` 逐条比对，多一行少一行都红。
 *
 * 工具面恰好四类：文件 / 目标 / 计划 / 技能。**不挂** `mcp__rea__*`、web 工具、
 * bash/pwsh、jobs、terminal、subagent、todo、worktree —— 这些由宿主默认 preset 提供，
 * 这里靠"只挂自己的组合"把它们挡在外面，而不是删代码。
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { DesDesignError } from '../errors.js'

/** 预设 id：会话恢复、左栏挑选、测试断言都用这一个。 */
export const PRESET_ID = 'des-design'

const PRESET_NAME = '设计助手'

const PRESET_DESCRIPTION = '设计工作台内嵌助手：文件 / 目标 / 计划 / 技能四类工具，不含 MCP 与终端。'

/**
 * 身份段不在这里：`design-agent.ts` 的 `DESIGN_PERSONA` 已经挂到 Agent 的
 * `design-workbench` section。再挂一行 preset persona 会出现两套口径（尤其
 * “能不能联网”相反），所以 preset 只负责工具组合。
 */

/**
 * 计划模式身份段（`plan-mode` 的 `config.section`，非空是宿主要求）。
 *
 * 只描述"在计划模式里怎么工作"，不替换 persona；措辞与 DSH 基础 bundle 对齐，
 * 避免两套规则冲突。
 */
const PLAN_SECTION = [
  'You are in plan mode. Stay in plan mode until exit_plan_mode succeeds or the user switches the session mode.',
  'Imperative language to implement changes means plan the implementation, not execute it.',
  'Explore first with non-mutating reads; do not edit files, change configuration, commit, or carry out the plan.',
  'When ready, call exit_plan_mode with the complete plan markdown, starting with a # title; make it the only and final tool call in that response.',
].join('\n')

/** 计划模式组：`planMode` 服务是 per-agent 生命周期，必须放进 entry-local realm。 */
export const PLAN_GROUP_ID = 'planning'

/** 一类工具 = 一行声明。`family` 只用于界面分类与测试断言。 */
export interface PresetToolRow {
  readonly family: 'file' | 'goal' | 'plan' | 'skill'
  readonly id: string
  readonly name: string
  readonly config?: Record<string, unknown>
}

/** 四类工具，顺序即界面展示顺序。 */
export const PRESET_TOOLS: readonly PresetToolRow[] = [
  {
    family: 'file',
    id: 'tool-str-replace-editor',
    name: '@deepseek-ai/dsh-tool-str-replace-editor',
    config: { maxOutputChars: 16000 },
  },
  { family: 'goal', id: 'tool-goal', name: '@deepseek-ai/dsh-tool-goal' },
  { family: 'plan', id: 'plan-mode', name: '@deepseek-ai/dsh-plan-mode' },
  { family: 'skill', id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
]

/** 计划模式组行：group + isolate，内部才是 `plan-mode` 本体。 */
export function planGroupRow(): {
  id: string
  name: 'cordis:group'
  group: true
  isolate: { planMode: true }
  config: Array<{ id: string; name: string; config: { section: string } }>
} {
  return {
    id: PLAN_GROUP_ID,
    name: 'cordis:group',
    group: true,
    isolate: { planMode: true },
    config: [{ id: 'plan-mode', name: '@deepseek-ai/dsh-plan-mode', config: { section: PLAN_SECTION } }],
  }
}

/** 声明文件的路径（相对 DSH 根）。 */
export const PRESET_FILE = join('.agent-presets', PRESET_ID, 'agent.cordis.yml')

/** 声明行：persona 在前，工具行在后（plan 以组行出现，skill 先挂文件系统发现器）。 */
export const DEFAULT_PRESET_ORDER = 7

type PresetPluginRow =
  | { id: string; name: string; config?: Record<string, unknown> }
  | ReturnType<typeof planGroupRow>

/** 声明快照；`order` 由注册表规模算出，缺省回落 `DEFAULT_PRESET_ORDER`。 */
export function presetDefinition(order: number = DEFAULT_PRESET_ORDER): {
  id: string
  name: string
  description: string
  order: number
  plugins: PresetPluginRow[]
} {
  const skillRow = PRESET_TOOLS.find(row => row.family === 'skill')
  const flatRows = PRESET_TOOLS.filter(row => row.family !== 'plan' && row.family !== 'skill').map(row => ({
    id: row.id,
    name: row.name,
    ...(row.config === undefined ? {} : { config: { ...row.config } }),
  }))
  return {
    id: PRESET_ID,
    name: PRESET_NAME,
    description: PRESET_DESCRIPTION,
    order,
    plugins: [
      ...flatRows,
      planGroupRow(),
      { id: 'skill-filesystem', name: '@deepseek-ai/dsh-skill-filesystem' },
      ...(skillRow === undefined ? [] : [{ id: skillRow.id, name: skillRow.name }]),
    ],
  }
}

/** 界面与测试共用的工具面快照：恰好四条，且都不带 `mcp__` 前缀。 */
export function toolSurface(): Array<{ family: PresetToolRow['family']; id: string; name: string }> {
  return PRESET_TOOLS.map(row => ({ family: row.family, id: row.id, name: row.name }))
}

/**
 * 断言工具面没被污染。
 *
 * @param names - 实际挂载的工具名（取自 `ctx.tools.schemas()` 或声明行）。
 * @throws DesDesignError `AGENT_UNAVAILABLE`：出现 MCP 前缀或数量不是四类。
 */
export function assertToolSurface(names: readonly string[]): void {
  for (const name of names) {
    if (name.startsWith('mcp__') || name.includes('rea__')) {
      throw new DesDesignError('AGENT_UNAVAILABLE', `工具面被污染：${name}`)
    }
  }
  if (names.length !== PRESET_TOOLS.length) {
    throw new DesDesignError('AGENT_UNAVAILABLE', `工具面应为 ${PRESET_TOOLS.length} 类，实际 ${names.length}`)
  }
}

/**
 * 读声明文件里的行 id 与包名（只解析顶层的 `- id:` / `name:`）。
 *
 * 不引 YAML 依赖：这里只需要比对身份，不需要还原完整结构。
 *
 * @param dshHome - DSH 根目录。
 * @returns 每行的 id 与包名；文件不存在时返回 null。
 */
export function readPresetRows(dshHome: string): Array<{ id: string; name: string }> | null {
  let text: string
  try {
    text = readFileSync(join(dshHome, PRESET_FILE), 'utf8')
  } catch {
    return null
  }
  const rows: Array<{ id: string; name: string }> = []
  for (const line of text.split(/\r?\n/)) {
    const id = /^- id:\s*['"]?([\w.-]+)['"]?\s*$/.exec(line)
    if (id?.[1] !== undefined) {
      rows.push({ id: id[1], name: '' })
      continue
    }
    const name = /^\s+name:\s*['"]?([@\w./-]+)['"]?\s*$/.exec(line)
    const last = rows[rows.length - 1]
    if (name?.[1] !== undefined && last !== undefined && last.name === '') last.name = name[1]
  }
  return rows
}

/** registry 的最小面（结构性类型，避免依赖宿主包的运行时类型）。 */
export interface PresetRegistryLike {
  resolve(id?: string): Promise<{ id: string; broken?: string }>
  register(definition: ReturnType<typeof presetDefinition>): Promise<() => Promise<void>>
  /** 把组合挂到某个 Agent 的 scope；缺了它就只能靠 `meta.agentPreset` 兜底。 */
  mount?(ctx: unknown, id?: string): Promise<unknown>
  /** 现有花名册；有它才能把「设计模式」排在末位，缺了用固定兜底值。 */
  list?(): Promise<{ presets: readonly unknown[] }>
}

/**
 * 算出「设计模式」在花名册里的位置：排在现有条目之后。
 *
 * @param registry - 宿主 `agentPresets` 服务；没有 `list` 时用兜底值。
 * @returns 大于现有条目数的序位，且不小于兜底值。
 */
export async function presetOrder(registry: PresetRegistryLike): Promise<number> {
  if (registry.list === undefined) return DEFAULT_PRESET_ORDER
  try {
    const roster = await registry.list()
    return roster.presets.length + 1
  } catch {
    // 读花名册只影响排序，失败就退回固定序位，不让整个预设登记失败。
    return DEFAULT_PRESET_ORDER
  }
}

/**
 * 保证 preset 可用：先找已声明的 `des-design`，找不到再登记一份。
 *
 * 登记失败一律转成 `AGENT_UNAVAILABLE`，由对话层降级到裸模型（不静默假装有工具）。
 *
 * @param registry - 宿主 `agentPresets` 服务。
 * @returns 实际使用的预设 id。
 */
export async function ensurePreset(registry: PresetRegistryLike | undefined): Promise<string> {
  if (registry === undefined) throw new DesDesignError('AGENT_UNAVAILABLE', '宿主没有 agentPresets 服务')
  try {
    const existing = await registry.resolve(PRESET_ID)
    if (existing.broken === undefined || existing.broken === '') return existing.id
  } catch {
    // 没有声明就是"待登记"，不是失败；下面登记失败才算失败。
  }
  try {
    await registry.register(presetDefinition(await presetOrder(registry)))
    return PRESET_ID
  } catch (error) {
    throw new DesDesignError('AGENT_UNAVAILABLE', `预设登记失败：${error instanceof Error ? error.message : String(error)}`)
  }
}
