/**
 * `/` 菜单的设计技能目录（design skill catalog）。
 *
 * 唯一来源是宿主 `ctx.skills` 注册表：`snapshot()` 带 `cwd` 读取，按
 * `userInvocable` 过滤，再按显式设计白名单收窄。这样与 DeepSeek Harness 的
 * `skill/list` 语义一致：菜单只展示用户能直接 `/name` 调用的技能。
 *
 * 与旧实现的差别：不再用名字子串猜设计技能，也不再丢弃 `complete` 标志；
 * 首拉失败返回 `complete=false`，由客户端重试，避免菜单永久为空。
 */

import type { SkillCatalog, SkillOption } from '../../shared/chat-contract.js'
import type { ProjectKind } from '../../shared/contract.js'

interface SkillHost {
  get(name: string): unknown
}

/** 设计域显式白名单；顺序即缺省菜单顺序。名字必须是技能 frontmatter 的 `name`。 */
export const DESIGN_SKILL_NAMES: readonly string[] = [
  'design-core',
  'guizang-page-skill',
  'guizang-ppt-skill',
  'guizang-social-card-skill',
  'magazine-web-ppt',
  'web-design',
  'web-design-guidelines',
  'emil-design-eng',
  'humanizer-zh',
  'dsh-ppt',
]

/**
 * 按落点置顶的技能：组内顺序即菜单顺序，不存在的名字自动跳过。
 *
 * 为什么按落点分组：同一个 `/` 菜单，在网页工位先把做网页的技能排前面，
 * 在卡片工位先把做卡片的排前面，比一份全局顺序更接近用户下一步动作。
 */
const PINNED_SKILLS: Readonly<Record<ProjectKind, readonly string[]>> = {
  page: ['guizang-page-skill', 'magazine-web-ppt', 'web-design', 'web-design-guidelines', 'emil-design-eng'],
  ppt: ['guizang-ppt-skill', 'magazine-web-ppt', 'dsh-ppt'],
  card: ['guizang-social-card-skill', 'design-core'],
  text: ['humanizer-zh', 'design-core'],
}

const ORDER = new Map(DESIGN_SKILL_NAMES.map((name, index) => [name, index]))

/** `station` 只接受四个落点；其余值等价于缺省，不影响菜单。 */
export function stationOf(value: unknown): ProjectKind | undefined {
  return value === 'page' || value === 'ppt' || value === 'card' || value === 'text' ? value : undefined
}

/**
 * 排序与置顶标记。
 *
 * @param items - 白名单过滤后的技能项。
 * @param station - 当前落点；缺省不置顶。
 * @returns 新数组，入参不被修改。
 */
export function orderSkills(items: SkillOption[], station?: ProjectKind): SkillOption[] {
  const pin = station === undefined ? [] : PINNED_SKILLS[station]
  const pinnedRank = new Map(pin.map((name, index) => [name, index]))
  const rankOf = (item: SkillOption): number => {
    const hit = pinnedRank.get(item.name)
    return hit === undefined ? pin.length + (ORDER.get(item.name) ?? ORDER.size) : hit
  }
  return items
    .map(item => (pinnedRank.has(item.name) ? { ...item, pinned: true } : item))
    .sort((left, right) => rankOf(left) - rankOf(right))
}

/** 宿主技能服务的结构面；只声明用到的入口。 */
interface SkillServiceLike {
  snapshot?(options?: { cwd?: string; signal?: AbortSignal }): Promise<{ skills?: unknown[]; complete?: boolean }>
  list?(options?: { cwd?: string; signal?: AbortSignal }): Promise<unknown[]>
}

export interface SkillCatalogOptions {
  /** 会话工作目录；有它才能看到工程级技能。 */
  cwd?: string
  signal?: AbortSignal
  /** 当前落点；决定哪些技能置顶。非法值忽略。 */
  station?: string
}

/** 兼容旧调用：从任意摘要里取名字。 */
export function skillNameOf(item: unknown): string {
  if (typeof item === 'string') return item
  if (typeof item !== 'object' || item === null) return ''
  const row = item as { name?: unknown; id?: unknown; title?: unknown }
  if (typeof row.name === 'string') return row.name
  if (typeof row.id === 'string') return row.id
  if (typeof row.title === 'string') return row.title
  return ''
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.replaceAll(/\s+/g, ' ').trim() : ''
}

function invocationOf(item: unknown): { modelInvocable: boolean; userInvocable: boolean } {
  if (typeof item !== 'object' || item === null) return { modelInvocable: true, userInvocable: true }
  const invocation = (item as { invocation?: unknown }).invocation
  if (typeof invocation !== 'object' || invocation === null) return { modelInvocable: true, userInvocable: true }
  const row = invocation as { modelInvocable?: unknown; userInvocable?: unknown }
  return {
    modelInvocable: row.modelInvocable !== false,
    userInvocable: row.userInvocable !== false,
  }
}

/** 把注册表摘要投影成菜单项；不在白名单或不可用户调用时返回 null。 */
export function toSkillOption(item: unknown): SkillOption | null {
  const name = skillNameOf(item)
  const rank = ORDER.get(name)
  if (rank === undefined) return null
  const invocation = invocationOf(item)
  if (!invocation.userInvocable) return null
  const description = textOf((item as { description?: unknown }).description)
  return {
    name,
    label: name,
    ...(description === '' ? {} : { description: description.slice(0, 160) }),
    modelInvocable: invocation.modelInvocable,
  }
}

/**
 * 读取设计技能目录。
 *
 * 宿主缺失返回空且 `complete=false`——菜单会重试，而不是把“不可用”缓存成“没有”。
 * 注册表抛错同样降级：`/skills` 不能拖垮对话入口；错误由客户端重试与日志观察。
 *
 * @param host - 提供 `skills` 的宿主上下文。
 * @param options - 会话 `cwd`、落点与取消信号。
 */
export async function listDesignSkills(host: SkillHost, options: SkillCatalogOptions = {}): Promise<SkillCatalog> {
  const service = host.get('skills') as SkillServiceLike | undefined
  if (service === undefined) return { items: [], complete: false }
  try {
    const request = {
      ...(options.cwd === undefined || options.cwd === '' ? {} : { cwd: options.cwd }),
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    }
    let rows: unknown[] = []
    let complete = true
    if (typeof service.snapshot === 'function') {
      const snapshot = await service.snapshot(request)
      rows = snapshot.skills ?? []
      complete = snapshot.complete !== false
    } else if (typeof service.list === 'function') {
      rows = await service.list(request)
    }
    const seen = new Set<string>()
    const items: SkillOption[] = []
    for (const row of rows) {
      const option = toSkillOption(row)
      if (option === null || seen.has(option.name)) continue
      seen.add(option.name)
      items.push(option)
    }
    return { items: orderSkills(items, stationOf(options.station)), complete }
  } catch {
    // provider 来自第三方插件；这里只做菜单降级，错误通过 complete=false 暴露给重试。
    return { items: [], complete: false }
  }
}
