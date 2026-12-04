/**
 * 配置解析（只读，不写全局环境）。
 *
 * Loader 行的 `config` 被后续层覆盖时是整体替换，所以默认值必须写在代码里；
 * patch 里只放用户真正需要改的键（目前只有 `dataDir`）。
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

export interface DesDesignConfig {
  /** 作品根目录；缺省 `$DSH_HOME/des-design`。 */
  dataDir: string
  /** 内部追踪开关；默认开，显式 `trace: false` 才关。 */
  trace: boolean
  /**
   * 可选的单步输出预算（token）。
   *
   * 缺省不传，交给 Harness 使用所选模型自己的 `defaultMaxTokens`
   * （DeepSeek 为 256000）；只有显式配置才覆盖。这样不会用插件默认值
   * 把推理模型的输出空间压到比提供商允许的更小。
   */
  maxTokens?: number
}

const MIN_MAX_TOKENS = 1024
/** DeepSeek 公开的单次输出上限；显式配置钳制在此范围内。 */
const MAX_MAX_TOKENS = 256_000

/**
 * 把配置里的输出预算钳到可用区间；未配置时返回 undefined。
 *
 * @param value - Loader 行里的原始值。
 */
export function clampMaxTokens(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(MAX_MAX_TOKENS, Math.max(MIN_MAX_TOKENS, Math.trunc(value)))
}

/**
 * 解析 DSH 根目录：显式环境变量优先，其次 `~/.dsh`。
 *
 * @param env - 可注入的进程环境（测试用）。
 */
export function resolveDshHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DSH_HOME
  return typeof configured === 'string' && configured.trim() !== '' ? configured : join(homedir(), '.dsh')
}

/**
 * 解析插件配置。
 *
 * @param raw - Loader 行里的 config；未知键忽略。
 * @param env - 可注入的进程环境（测试用）。
 * @returns 带默认值、可直接使用的配置。
 */
export function resolveConfig(
  raw: Record<string, unknown> | undefined,
  env: NodeJS.ProcessEnv = process.env,
): DesDesignConfig {
  const dataDir =
    typeof raw?.dataDir === 'string' && raw.dataDir.trim() !== ''
      ? raw.dataDir
      : join(resolveDshHome(env), 'des-design')
  const maxTokens = clampMaxTokens(raw?.maxTokens)
  return { dataDir, trace: raw?.trace !== false, ...(maxTokens === undefined ? {} : { maxTokens }) }
}
