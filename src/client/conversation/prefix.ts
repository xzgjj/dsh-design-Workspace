/**
 * 对话工作台的载体适配（纯函数，无 React、无 DOM）。
 *
 * 单独成模块有两个原因：
 * 1. 这两处逻辑是"我们自己写的"，必须能被单测直接覆盖；
 * 2. `scripts/build.mjs` 会把它单独打成 Node ESM，测试可 import，
 *    不必启动浏览器 IIFE bundle。
 */

import { ZH_FLAT } from '../../vendor/rea/client/locale.js'
import type { FetchLike, Translate } from '../types.js'

/** rea 的 client 以 `/rea/api` 为根；插件域前缀在这里补一次。 */
export const REA_PREFIX = '/des-design/api'

const REA_ZH = ZH_FLAT as unknown as Record<string, string>

/**
 * 生成带插件前缀的 fetch 包装。
 *
 * @param upstream - 宿主 fetch。
 * @param prefix - 插件域前缀（默认 `/des-design/api`）。
 * @returns rea client 可直接调用的 fetch（入参是 `/rea/api/*`）。
 */
export function createPrefixedFetch(upstream: FetchLike, prefix: string = REA_PREFIX): FetchLike {
  return (input, init) => upstream(`${prefix}${input}`, init)
}

/**
 * 把 rea 的中文字典接到宿主的翻译函数上。
 *
 * `createWorkbench` 自己负责 `{name}` 插值，所以这里只需返回模板。
 *
 * @param fallback - 插件命名空间的翻译函数（rea 字典没覆盖的键）。
 */
export function createTranslate(fallback: Translate): Translate {
  return (key: string) => {
    const template = REA_ZH[key]
    return template === undefined ? fallback(key) : template
  }
}
