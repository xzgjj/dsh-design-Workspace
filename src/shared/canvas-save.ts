/**
 * 画布保存闭环的共享契约（P29）。
 *
 * 三个消费方共用这一份，避免字符串各写一遍：
 *  - 画布页内的桥（`src/canvas-drawai/save-bridge.ts`，打进 `lib/canvas-drawai.js`）
 *  - 外壳的画布宿主（`src/client/canvas/view.ts`）
 *  - 单测（`tests/unit/canvas-save.test.mjs`）
 *
 * 边界：这里只有"端点字面量 + 消息形状 + 状态归类"，不含 DOM、不含 Node、不含画布语义。
 */

import { apiPath } from './api-paths.js'

/** drawai 单端点网关；桥只观察发往它的请求，不改写请求与响应。 */
export const CANVAS_SAVE_ENDPOINT = apiPath('/canvas/drawai/save')

/** 宿主侧状态查询（读 `.meta.json` + `stat`，不重算哈希）。 */
export const CANVAS_STATUS_ENDPOINT = apiPath('/canvas/drawai/status')

/** 父页 → iframe。 */
export const CANVAS_FLUSH = 'dsd:canvas/flush'
/** iframe → 父页：桥已就位（旧 bundle 不会发这条，宿主据此降级）。 */
export const CANVAS_READY = 'dsd:canvas/ready'
/** iframe → 父页：保存状态变化。 */
export const CANVAS_STATE = 'dsd:canvas/state'
/** iframe → 父页：flush 回执。 */
export const CANVAS_FLUSHED = 'dsd:canvas/flushed'

/** 保存状态：`unbound` 是"还没绑定文件"，不是失败。 */
export const CANVAS_SAVE_KINDS = ['unbound', 'idle', 'saving', 'saved', 'failed', 'conflict'] as const

export type CanvasSaveKind = (typeof CANVAS_SAVE_KINDS)[number]

/** 一份画布的保存现场；父页据此渲染徽标与判断"能不能安全切走"。 */
export interface CanvasSaveStatus {
  kind: CanvasSaveKind
  /** 当前文件绝对路径（未绑定为空串）。 */
  path: string
  /** 内容指纹（与宿主的 revision 同算法）。 */
  revision: string
  /** 最后一次状态变化的时刻（epoch ms）。 */
  at: number
  /** 失败原因，原样展示给用户。 */
  error: string
  /** 是否有未落盘的改动（防抖窗口 + 在飞请求）。 */
  pending: boolean
}

/** flush 回执。 */
export interface CanvasFlushResult {
  ok: boolean
  revision?: string
  error?: string
}

/** 消息联合；`readCanvasMessage` 只放行这四种，其余一律丢弃。 */
export type CanvasMessage =
  | { type: typeof CANVAS_READY }
  | { type: typeof CANVAS_STATE; status: CanvasSaveStatus }
  | { type: typeof CANVAS_FLUSH; id: string }
  | { type: typeof CANVAS_FLUSHED; id: string; ok: boolean; revision?: string; error?: string }

/** 尚未收到任何状态时的初值：不假装"已保存"。 */
export function emptyCanvasStatus(): CanvasSaveStatus {
  return { kind: 'unbound', path: '', revision: '', at: 0, error: '', pending: false }
}

/** 状态是否属于某个已知取值。 */
export function isCanvasSaveKind(value: unknown): value is CanvasSaveKind {
  return typeof value === 'string' && (CANVAS_SAVE_KINDS as readonly string[]).includes(value)
}

/**
 * 把状态归一成"能渲染的那一份"。
 *
 * 来自 iframe 的消息是不可信输入（同源也要防串），所以逐字段收口：
 * 未知 kind 退回 `unbound`，非字符串字段一律空串，`pending` 只认布尔 true。
 */
export function normalizeCanvasStatus(value: unknown): CanvasSaveStatus {
  if (typeof value !== 'object' || value === null) return emptyCanvasStatus()
  const record = value as Record<string, unknown>
  const kind = isCanvasSaveKind(record.kind) ? record.kind : 'unbound'
  return {
    kind,
    path: typeof record.path === 'string' ? record.path : '',
    revision: typeof record.revision === 'string' ? record.revision : '',
    at: typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : 0,
    error: typeof record.error === 'string' ? record.error : '',
    pending: record.pending === true,
  }
}

/**
 * 校验一条 postMessage 载荷。
 *
 * 同源 iframe 也会被第三方脚本注入，所以必须同时确认：
 * 来源窗口是父页（由调用方比对 `event.source`）、来源 origin 相同、type 在四种白名单内。
 */
export function readCanvasMessage(data: unknown, origin: string, expectedOrigin: string): CanvasMessage | null {
  if (typeof data !== 'object' || data === null) return null
  if (origin !== expectedOrigin) return null
  const record = data as Record<string, unknown>
  const type = record.type
  if (type === CANVAS_READY) return { type: CANVAS_READY }
  if (type === CANVAS_STATE) return { type: CANVAS_STATE, status: normalizeCanvasStatus(record.status) }
  if (type === CANVAS_FLUSH && typeof record.id === 'string') return { type: CANVAS_FLUSH, id: record.id }
  if (type === CANVAS_FLUSHED && typeof record.id === 'string') {
    return {
      type: CANVAS_FLUSHED,
      id: record.id,
      ok: record.ok === true,
      ...(typeof record.revision === 'string' ? { revision: record.revision } : {}),
      ...(typeof record.error === 'string' ? { error: record.error } : {}),
    }
  }
  return null
}

/** 徽标的语气与文案键；文本由 `t()` 出，避免这里写死中文。 */
export interface CanvasBadge {
  tone: 'quiet' | 'busy' | 'ok' | 'bad'
  key: string
}

/** 状态 → 徽标。`saved` 与 `idle` 的差别就是"有没有 revision 可显示"。 */
export function canvasBadge(status: CanvasSaveStatus): CanvasBadge {
  if (status.kind === 'saving') return { tone: 'busy', key: 'canvas.save.saving' }
  if (status.kind === 'failed') return { tone: 'bad', key: 'canvas.save.failed' }
  if (status.kind === 'conflict') return { tone: 'bad', key: 'canvas.save.conflict' }
  if (status.kind === 'saved') return { tone: 'ok', key: 'canvas.save.saved' }
  if (status.kind === 'idle') return { tone: 'quiet', key: 'canvas.save.idle' }
  return { tone: 'quiet', key: 'canvas.save.unbound' }
}

/** 这个状态是否"现在不能安全地切走"。失败与冲突都算：本地改动还在内存里。 */
export function blocksSwitch(status: CanvasSaveStatus): boolean {
  return status.pending || status.kind === 'saving' || status.kind === 'failed' || status.kind === 'conflict'
}

/** revision 只显示前 7 位：够辨认，又不把整串塞进 30px 顶栏。 */
export function shortRevision(revision: string): string {
  return revision.length <= 7 ? revision : revision.slice(0, 7)
}
