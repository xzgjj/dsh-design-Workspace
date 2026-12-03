/**
 * 引擎注册表（S1）：按产物家族取适配器，没人实现就返回 null。
 *
 * 只做路由，不做探测缓存 —— 探测有副作用（import 引擎模块），交给调用方
 * 在真正的时机（`/status`、`/engine`）触发。
 */

import type { EngineAdapter, EngineKind } from './contract.js'

export interface EngineRegistry {
  get(kind: EngineKind): EngineAdapter | null
  list(): EngineAdapter[]
}

/**
 * 建注册表。
 *
 * @param adapters - 已构造的适配器；同 kind 后到者覆盖先到者（便于测试替身）。
 */
export function createEngineRegistry(adapters: readonly EngineAdapter[]): EngineRegistry {
  const map = new Map<EngineKind, EngineAdapter>()
  for (const adapter of adapters) map.set(adapter.kind, adapter)
  return {
    get: kind => map.get(kind) ?? null,
    list: () => [...map.values()],
  }
}
