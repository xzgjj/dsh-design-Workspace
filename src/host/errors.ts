/**
 * Host 侧统一错误模型。
 *
 * 规则（`AGENTS.md` 红线 4）：底层抛 `DesDesignError`，只在路由边界
 * 与 CLI 顶层翻译成输出；`catch {}` 只允许出现在可解释的释放场景。
 */

import type { Envelope, ErrorCode } from '../shared/contract.js'

/** 错误码到 HTTP 状态的唯一映射；与 `ERROR_CODES` 一一对应。 */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  METHOD_NOT_ALLOWED: 405,
  INTERNAL: 500,
  BAD_REQUEST: 400,
  PAYLOAD_TOO_LARGE: 413,
  REVISION_CONFLICT: 409,
  OP_UNSUPPORTED: 422,
  PROJECT_NOT_FOUND: 404,
  ENGINE_UNAVAILABLE: 503,
  ENGINE_VERSION: 503,
  RENDER_FAILED: 502,
  EXPORT_FAILED: 502,
  NO_MODEL: 503,
  NO_VISION_MODEL: 503,
  AGENT_UNAVAILABLE: 503,
  TURN_BUSY: 409,
  CANCELED: 409,
  PROVIDER_ERROR: 502,
  SKILL_MISSING: 503,
  JOB_INTERRUPTED: 409,
  DISK_FULL: 507,
  ASSET_MISSING: 404,
  BRIDGE_DISABLED: 503,
  BRIDGE_DENIED: 403,
  BRIDGE_TIMEOUT: 504,
}

/**
 * 插件统一的领域错误。
 *
 * 抛出条件写在调用点注释里；`INTERNAL` 只由 `toEnvelope` 包装未知异常时产生。
 */
export class DesDesignError extends Error {
  readonly code: ErrorCode
  readonly details?: unknown

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown; details?: unknown }) {
    super(message, options?.cause === undefined ? undefined : { cause: options.cause })
    this.name = 'DesDesignError'
    this.code = code
    this.details = options?.details
  }
}

/** 取错误码对应的 HTTP 状态。 */
export function statusFor(code: ErrorCode): number {
  return ERROR_STATUS[code]
}

/**
 * 把任意异常翻译成失败信封。
 *
 * 未知异常统一为 `INTERNAL`，消息保留原因但不含栈，栈只进日志。
 */
export function toEnvelope(error: unknown): Envelope<never> {
  if (error instanceof DesDesignError) {
    return {
      ok: false,
      error: { code: error.code, message: error.message, details: error.details },
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { ok: false, error: { code: 'INTERNAL', message: `内部错误：${message}` } }
}

/** 断言式辅助：条件不成立就抛指定错误码。 */
function ensure(condition: unknown, code: ErrorCode, message: string): asserts condition {
  if (!condition) throw new DesDesignError(code, message)
}

