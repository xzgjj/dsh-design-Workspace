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
  /** 单步输出预算（token）；默认 8192，钳制在 1024–32768。 */
  maxTokens: number
}

/** 推理模型要先花预算思考，4096 会在写出任何内容前耗尽，默认抬到 8192。 */
export const DEFAULT_MAX_TOKENS = 8192
const MIN_MAX_TOKENS = 1024
const MAX_MAX_TOKENS = 32768

/**
 * 把配置里的输出预算钳到可用区间；非法值回默认。
 *
 * @param value - Loader 行里的原始值。
 */
export function clampMaxTokens(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_TOKENS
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
  return { dataDir, trace: raw?.trace !== false, maxTokens: clampMaxTokens(raw?.maxTokens) }
}
