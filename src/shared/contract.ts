/**
 * 对外契约（Contract）。
 *
 * 只放跨层共享的类型与常量：Host 路由、Client、CLI、测试都从这里取，
 * 避免同一件事写两遍。没有 Node / React / I/O 依赖。
 */

/** 页面与 Host 之间的接口版本；任何不兼容变更都必须递增。 */
export const CONTRACT_VERSION = 1 as const

/** 引擎适配层版本（本步尚未接引擎，固定 0）。 */
export const ADAPTER_VERSION = 0 as const

/** 路由前缀，Client 只认这一处。 */
export const API_PREFIX = '/des-design/api' as const

/** 左右两半共用的错误码。 */
export const ERROR_CODES = [
  'FORBIDDEN',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'INTERNAL',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

/** 统一响应信封：成功一定有 data，失败一定有 error。 */
export type Envelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string } }

export interface ModelSelection {
  provider: string
  model: string
}

/** 引擎状态先留空壳，接入 `dsh-ppt` 引擎时再填。 */
export interface EngineStatus {
  ok: boolean
  root: string | null
  packageVersion: string | null
}

export interface StatusView {
  app: 'des-design'
  packageVersion: string
  contractVersion: number
  adapterVersion: number
  engine: EngineStatus
  agent: { available: boolean }
  model: { current: ModelSelection | null }
  /** 已接通的能力；本步只有入口与状态。 */
  capabilities: string[]
}
