/**
 * 读宿主技能摘要的唯一入口。
 *
 * `skills.list()` 可能是异步的，也可能返回非数组或直接抛错；两种情况都按
 * "没有装技能"降级。`/status` 与 `/skills` 共用这一份实现，避免两处漂移。
 */

interface SkillHost {
  get(name: string): unknown
}

interface SkillsLike {
  list(): unknown
}

async function asService(host: SkillHost): Promise<SkillsLike | null> {
  try {
    const service = host.get('skills') as SkillsLike | undefined
    return service !== undefined && typeof service.list === 'function' ? service : null
  } catch {
    return null
  }
}

/** 返回原始摘要数组；读不到时为空数组。 */
export async function readSkillRows(host: SkillHost): Promise<unknown[]> {
  const service = await asService(host)
  if (service === null) return []
  try {
    const value = await service.list()
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}
