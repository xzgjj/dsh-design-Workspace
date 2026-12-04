/**
 * 未注入引擎时的占位实现（Host 与桥 CLI 共用）。
 *
 * 只服务状态探测与"明确降级"：任何构建/导入/读取都抛 `ENGINE_UNAVAILABLE`，
 * 绝不返回半成品冒充成功。放在适配层而不是两个入口各写一份，避免两处漂移。
 */

import { DesDesignError } from '../errors.js'
import type { EngineAdapter } from './engine.js'
import { emptyStyles } from './contract.js'

/**
 * 造一个离线引擎。
 *
 * @param reason - 给界面与模型看的原因，说明"为什么不可用"。
 */
export function createOfflineEngine(reason = '未注入 PPT 引擎'): EngineAdapter {
  const fail = async (): Promise<never> => {
    throw new DesDesignError('ENGINE_UNAVAILABLE', reason)
  }
  const impl = {
    probe: async () => ({ ok: false, capabilities: {}, root: null, packageVersion: null, reason }),
    build: fail,
    exportDeck: fail,
    styles: async () => emptyStyles(reason),
    importDeck: fail,
    read: fail,
    edit: fail,
    undo: fail,
  }
  // 结构已覆盖运行时用到的全部方法；`EngineAdapter` 由 `createEngine` 推导，
  // 这里只做一次收敛，避免在调用点各自写 `as never`。
  return impl as unknown as EngineAdapter
}
