/**
 * 共享的形状判定（无 I/O）。
 *
 * 只收跨模块复用的极小工具；判定失败一律返回 false，不抛异常，
 * 以便路由层把原因统一翻译成 `BAD_REQUEST`。
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}
