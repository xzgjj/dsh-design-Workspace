/**
 * 动效决策（纯函数）。
 *
 * 只放时长、曲线、退场/进场窗口与 FLIP 数学；不碰 DOM、不读系统设置，
 * 便于在无浏览器环境直接单测（`AGENTS.md` §3：shared 无 Node / React / I/O）。
 */

/** 场景种类；新增场景必须先在这里登记，再写 CSS。 */
export type MotionKind = 'page' | 'panel' | 'pill' | 'screen' | 'nudge' | 'fade'

/** 矩形只用四个数，避免 shared 依赖 DOM 的 `DOMRect`。 */
export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface MotionOptions {
  /** 系统"减少动态效果"开关。 */
  reduced?: boolean
  /** 键盘触发（⌘1–4 / ⌘K），时长再乘 0.75。 */
  keyboard?: boolean
}

export interface MotionPlan {
  /** 毫秒；减少动效时为 150。 */
  duration: number
  /** CSS easing 字符串。 */
  easing: string
  /** 旧内容淡出结束的进度（0–1）。 */
  fadeOutUntil: number
  /** 新内容开始淡入的进度（0–1）。 */
  fadeInFrom: number
  /** 减少动效时禁止位移与缩放。 */
  allowTransform: boolean
}

interface MotionRow {
  duration: number
  easing: string
  fadeOutUntil: number
  fadeInFrom: number
}

/** 桌面口径：手机区间 × 2/3（`ANIMATION-CONTINUITY.md` §4.3）。 */
export const MOTION_TABLE: Readonly<Record<MotionKind, MotionRow>> = {
  page: { duration: 360, easing: 'cubic-bezier(.32,.72,0,1)', fadeOutUntil: 0.3, fadeInFrom: 0.5 },
  panel: { duration: 280, easing: 'cubic-bezier(.32,.72,0,1)', fadeOutUntil: 0.25, fadeInFrom: 0.5 },
  pill: { duration: 280, easing: 'cubic-bezier(.32,.72,0,1)', fadeOutUntil: 0, fadeInFrom: 0 },
  screen: { duration: 180, easing: 'ease-in-out', fadeOutUntil: 0.3, fadeInFrom: 0.5 },
  nudge: { duration: 150, easing: 'ease-out', fadeOutUntil: 0, fadeInFrom: 0 },
  fade: { duration: 150, easing: 'ease-out', fadeOutUntil: 0, fadeInFrom: 0 },
}

const REDUCED_DURATION = 150
const KEYBOARD_FACTOR = 0.75

/**
 * 解析一次过渡的时长、曲线与窗口。
 *
 * @param kind - 场景种类；未知值按 `fade` 处理，保证调用方不会因为拼错而抛错。
 * @param options - 减少动效 / 键盘触发。
 */
export function resolveMotion(kind: string, options: MotionOptions = {}): MotionPlan {
  const row = MOTION_TABLE[kind as MotionKind] ?? MOTION_TABLE.fade
  if (options.reduced === true) {
    return { duration: REDUCED_DURATION, easing: 'ease-out', fadeOutUntil: 0, fadeInFrom: 0, allowTransform: false }
  }
  const duration = options.keyboard === true ? Math.round(row.duration * KEYBOARD_FACTOR) : row.duration
  return {
    duration,
    easing: row.easing,
    fadeOutUntil: row.fadeOutUntil,
    fadeInFrom: row.fadeInFrom,
    allowTransform: true,
  }
}

/**
 * FLIP 反向位移：把元素从"末帧位置"视觉上放回"首帧位置"。
 *
 * @returns 需要先写入 CSS 变量的位移与缩放；两矩形相同时全零。
 */
export function flipDelta(from: Rect, to: Rect): { x: number; y: number; scaleX: number; scaleY: number } {
  const scaleX = from.width === 0 || to.width === 0 ? 1 : from.width / to.width
  const scaleY = from.height === 0 || to.height === 0 ? 1 : from.height / to.height
  return {
    x: from.x - to.x,
    y: from.y - to.y,
    scaleX,
    scaleY,
  }
}

/**
 * 列表交错延迟；超过上限直接返回 0，避免尾部排长队。
 *
 * @param index - 元素序号（从 0 开始）。
 * @param step - 单步毫秒。
 * @param cap - 参与交错的最大数量。
 */
export function staggerDelay(index: number, step = 30, cap = 8): number {
  if (!Number.isFinite(index) || index < 0 || index >= cap) return 0
  return Math.round(index * step)
}
