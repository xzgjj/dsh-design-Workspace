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
  return { dataDir, trace: raw?.trace !== false }
}
