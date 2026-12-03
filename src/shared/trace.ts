/**
 * 内部追踪契约（P13-2）：只记录模型调用与产物，供本机调试。
 *
 * 三条硬约束：
 * 1. 只记录事实（谁调用了哪个模型、产出了哪个文件），不记录正文；
 * 2. 密钥、Authorization、完整 prompt 永不落盘，属性先过 `redactAttrs`；
 * 3. 事件结构一旦外泄就按"内部契约"处理：路由要额外请求头，CLI 只在本机跑。
 */

/** 事件种类：本阶段只做模型与产物两类。 */
export const TRACE_KINDS = ['model', 'artifact'] as const
export type TraceKind = (typeof TRACE_KINDS)[number]

/** 事件状态：开始、成功、失败。 */
export type TraceStatus = 'start' | 'ok' | 'error'

/** 一条追踪事件；字段保持扁平，方便 JSONL 逐行读。 */
export interface TraceEvent {
  /** 事件 id（UUID）。 */
  id: string
  /** 同一次业务动作内共享的 span id；产物用 span 关联模型。 */
  span: string
  /** epoch ms。 */
  at: number
  kind: TraceKind
  /** 动作名，例如 `chat.stream`、`ppt.export`。 */
  name: string
  status: TraceStatus
  durationMs?: number
  attrs?: TraceAttrs
  error?: { code: string; message: string }
}

/** 属性值只允许标量，避免嵌套结构与正文混进日志。 */
export type TraceAttrs = Record<string, string | number | boolean>

/** 参数里不允许出现的键（大小写不敏感）。 */
const SECRET_KEY = /(key|secret|token|authorization|password|cookie)/i

/** 可能会带正文的参数名；只留摘要，不留原文。 */
const TEXT_KEY = /(prompt|message|content|text)/i

/** 摘要长度上限：够定位，不够复述。 */
export const TRACE_TEXT_LIMIT = 200

/** 把一段正文压成单行摘要；超长截断并标注省略。 */
export function summarizeText(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length <= TRACE_TEXT_LIMIT ? flat : `${flat.slice(0, TRACE_TEXT_LIMIT)}…`
}

/**
 * 脱敏属性表。
 *
 * - 命中密钥类键名：整条丢弃，连长度都不留；
 * - 命中正文类键名：折成摘要；
 * - 非标量：转成类型标记，不 `JSON.stringify` 未知对象。
 */
export function redactAttrs(input: Record<string, unknown> | undefined): TraceAttrs {
  const out: TraceAttrs = {}
  if (input === undefined) return out
  for (const [key, value] of Object.entries(input)) {
    if (SECRET_KEY.test(key) || value === undefined) continue
    if (TEXT_KEY.test(key) && typeof value === 'string') {
      out[key] = summarizeText(value)
      continue
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value
      continue
    }
    out[key] = typeof value
  }
  return out
}

/** 模型事件的标准属性；调用方只补差异字段。 */
export function modelAttrs(route: { provider: string; model: string }, extra: Record<string, unknown> = {}): TraceAttrs {
  return redactAttrs({ provider: route.provider, model: route.model, ...extra })
}

/** 产物事件的标准属性：路径、字节数、摘要。 */
export function artifactAttrs(path: string, bytes: number | null, extra: Record<string, unknown> = {}): TraceAttrs {
  return redactAttrs({ path, bytes: bytes ?? 'unknown', ...extra })
}

/** 查询条件；路由与 CLI 共用，非法值由调用方回落默认。 */
export interface TraceQuery {
  since?: number
  kind?: TraceKind
  limit?: number
}

/** 聚合统计的一行。 */
export interface TraceStatRow {
  kind: TraceKind
  name: string
  count: number
  errorCount: number
  p50Ms: number | null
  p95Ms: number | null
}

/** 单次查询的返回。 */
export interface TraceResult {
  events: TraceEvent[]
  /** 命中的总数；`events` 可能被 limit 截断。 */
  total: number
}
