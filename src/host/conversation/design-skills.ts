/**
 * 设计域技能提供方（design skill provider）。
 *
 * 目标：让 `/skills` 与 `/` 菜单出现 `design-core`、歸藏四件与 `dsh-ppt`，
 * 而**不改 profile**。做法是向宿主 `ctx.skills.registerProvider()` 注册一个只读
 * 提供方：技能仍留在原目录（`.dsh/skills` 与 `dsh-guizang-design/skills`），
 * 本插件只解析 `SKILL.md` 的 name/description 并在 `get()` 时读取正文。
 *
 * 已知边界：只收录白名单内的五个目录；新增技能必须显式登记，避免把用户
 * 私装的所有技能都倒进设计工作台。
 */

import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** 一个技能候选；字段名与宿主 `skills` 的摘要一致。 */
export interface DesignSkillCandidate {
  provider: string
  name: string
  description: string
  source: 'plugin'
  rank: number
  locator: string
  invocation: { modelInvocable: boolean; userInvocable: boolean }
}

/** 白名单：技能目录与展示名。 */
interface SkillSource {
  /** 相对 DSH 根或 profile 的路径段。 */
  segments: readonly string[]
  /** 缺少目录时的回退名（一般与目录名一致）。 */
  fallbackName: string
}

const SOURCES: readonly SkillSource[] = [
  { segments: ['.dsh', 'skills', 'design-core'], fallbackName: 'design-core' },
  { segments: ['.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills', 'guizang-page-skill'], fallbackName: 'guizang-page-skill' },
  { segments: ['.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills', 'guizang-ppt-skill'], fallbackName: 'guizang-ppt-skill' },
  { segments: ['.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills', 'guizang-social-card-skill'], fallbackName: 'guizang-social-card-skill' },
  { segments: ['.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-guizang-design', 'skills', 'humanizer-zh'], fallbackName: 'humanizer-zh' },
]

/** SKILL.md 的 YAML frontmatter 只需 name/description 两个字段。 */
function parseFrontmatter(text: string): { name: string; description: string } {
  const lines = text.split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return { name: '', description: '' }
  let name = ''
  let description = ''
  let collecting: 'name' | 'description' | null = null
  for (const line of lines.slice(1)) {
    if (line.trim() === '---') break
    if (collecting !== null && /^\s+\S/.test(line)) {
      const extra = line.trim()
      if (collecting === 'description') description = `${description}${description === '' ? '' : ' '}${extra}`
      continue
    }
    collecting = null
    const match = /^(name|description):\s*(.*)$/.exec(line)
    if (match === null) continue
    const key = match[1]
    const value = match[2]?.trim() ?? ''
    if (key === 'name') {
      name = value.replace(/^['"]|['"]$/g, '')
      collecting = 'name'
    } else {
      // `>` / `|` 是 YAML 块标量：内容在缩进行里，占位符本身不当作描述。
      description = value === '>' || value === '|' ? '' : value.replace(/^['"]|['"]$/g, '')
      collecting = 'description'
    }
  }
  return { name, description }
}

/** 目录是否存在且可读。 */
async function readable(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/** 读一个技能的摘要；目录不存在时返回 null。 */
async function readCandidate(root: string, source: SkillSource): Promise<DesignSkillCandidate | null> {
  const dir = join(root, ...source.segments)
  if (!(await readable(dir))) return null
  const file = join(dir, 'SKILL.md')
  try {
    const text = await readFile(file, 'utf8')
    const meta = parseFrontmatter(text)
    return {
      provider: 'des-design',
      name: meta.name !== '' ? meta.name : source.fallbackName,
      description: meta.description,
      source: 'plugin',
      rank: 50,
      locator: dir,
      invocation: { modelInvocable: true, userInvocable: true },
    }
  } catch {
    return null
  }
}

/** 宿主 `skills` 提供方的结构面（只声明用到的方法）。 */
export interface SkillProviderHost {
  registerProvider?(factory: () => {
    name: string
    list(): Promise<DesignSkillCandidate[]>
    get(candidate: DesignSkillCandidate, options: { signal?: AbortSignal }): Promise<DesignSkillCandidate & { content: string }>
  }): () => void
}

/**
 * 创建只读提供方。
 *
 * @param root - DSH 根目录；测试可传临时目录。
 */
export function createDesignSkillProvider(root: string = homedir()): {
  name: string
  list(): Promise<DesignSkillCandidate[]>
  get(candidate: DesignSkillCandidate, options: { signal?: AbortSignal }): Promise<DesignSkillCandidate & { content: string }>
} {
  const candidates = new Map<string, DesignSkillCandidate>()
  const load = async (): Promise<DesignSkillCandidate[]> => {
    const rows: DesignSkillCandidate[] = []
    for (const source of SOURCES) {
      const candidate = await readCandidate(root, source)
      if (candidate !== null) {
        candidates.set(candidate.name, candidate)
        rows.push(candidate)
      }
    }
    return rows
  }
  return {
    name: 'des-design',
    list: load,
    async get(candidate, options) {
      options.signal?.throwIfAborted()
      const known = candidates.get(candidate.name) ?? (await load()).find(row => row.name === candidate.name)
      if (known === undefined) throw new Error(`unknown design skill: ${candidate.name}`)
      const content = await readFile(join(known.locator, 'SKILL.md'), { encoding: 'utf8', signal: options.signal })
      return { ...known, content }
    },
  }
}

/**
 * 把提供方挂到宿主；宿主没有 `skills` 或没有 `registerProvider` 时静默跳过。
 *
 * @returns 注销函数；未注册时是空函数。
 */
export function mountDesignSkills(host: { get(name: string): unknown }): () => void {
  let service: SkillProviderHost | undefined
  try {
    service = host.get('skills') as SkillProviderHost | undefined
  } catch {
    return () => {}
  }
  if (service?.registerProvider === undefined) return () => {}
  const provider = createDesignSkillProvider()
  return service.registerProvider(() => provider)
}
