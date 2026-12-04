/**
 * 桥内核的纯机制：错误翻译、并发名额、截止时间。
 *
 * 这里不读文件、不认识业务：`service.ts` 只组合这些零件，
 * 因而策略与传输都能在单测里被单独驱动。
 */

import type { BridgeFailure } from '../../shared/bridge.js'
import type { ErrorCode } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'

/** 把错误码翻成"下一步"；模型与界面共用同一句人话。 */
export function hintFor(code: ErrorCode): string {
  switch (code) {
    case 'BRIDGE_DISABLED': return '打开总开关后重试'
    case 'BRIDGE_DENIED': return '在「权限」里打开该项；写类还要总闸与 confirm'
    case 'BRIDGE_TIMEOUT': return '调大超时或缩小 limit'
    case 'BAD_REQUEST': return '按 schema 改参数；界面会高亮对应输入框'
    case 'OP_UNSUPPORTED': return '先 tools/list 确认 id'
    case 'PROJECT_NOT_FOUND': return '用 projects_list 取一个存在的 id'
    case 'ENGINE_UNAVAILABLE': return '引擎未接通，属降级；只读能力仍可用'
    case 'DISK_FULL': return '清理磁盘或换保存位置'
    case 'PAYLOAD_TOO_LARGE': return '缩小请求或结果规模'
    default: return '复制诊断（含 requestId）后再排查'
  }
}

/** 任意异常 → 失败信封；只有本项目的 `DesDesignError` 保留业务码。 */
export function failureOf(error: unknown): BridgeFailure {
  if (error instanceof DesDesignError) {
    return {
      code: error.code,
      message: error.message,
      hint: hintFor(error.code),
      ...(error.details === undefined ? {} : { details: error.details }),
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { code: 'INTERNAL', message: `内部错误：${message}`, hint: hintFor('INTERNAL') }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 名额：读写分开限流，写串行避免两个孩子同时改同一工程。 */
export class Limiter {
  private active = 0
  private readonly queue: Array<() => void> = []

  constructor(private readonly limit: number) {}

  async acquire(): Promise<() => void> {
    if (this.active >= this.limit) await new Promise<void>(resolve => this.queue.push(resolve))
    this.active += 1
    let released = false
    return () => {
      if (released) return
      released = true
      this.active -= 1
      this.queue.shift()?.()
    }
  }
}

/** 截止时间保护：执行器即便忽略信号，也要按时返回超时错误。 */
export function withDeadline<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(signal.reason instanceof Error ? signal.reason : new DesDesignError('BRIDGE_TIMEOUT', '已中止'))
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    work.then(
      value => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      error => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}
