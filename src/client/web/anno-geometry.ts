/**
 * 批注几何（P7）：把父窗口坐标换成 iframe 文档内的归一化坐标。
 *
 * 口径与 `src/shared/annotations.ts` 一致：归一化到**文档**尺寸而不是视口尺寸，
 * 所以徽标画进文档后随滚动天然正确。全部是纯函数，方便单测。
 */

/** 默认页面名；页签没带 `meta.page` 时用它。 */
export const DEFAULT_PAGE = 'page.html'

/** 判定"点选"的最大位移（px）；超过即视为拖拽框选。来源：N-45。 */
export const POINT_TAP_PX = 4

/** 框选最小边长（px）；更小的抖动不算批注。来源：N-45。 */
export const REGION_MIN_PX = 6

/** 从页签 props 读工程与页面；缺一不可，缺了就不发批注请求。 */
export function idsOf(props: { tab: { meta?: Record<string, unknown> } }): { projectId: string; page: string } | null {
  const projectId = props.tab.meta?.projectId
  if (typeof projectId !== 'string' || projectId === '') return null
  const page = props.tab.meta?.page
  return { projectId, page: typeof page === 'string' && page !== '' ? page : DEFAULT_PAGE }
}

/** 归一化到 0..1，并夹在边界内。`NaN` 视为 0，避免坐标变成 `NaN%`。 */
function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}
/** 文档尺寸；读不到时退回视口尺寸，保证分母不为 0。 */
export function docSizeOf(frame: HTMLIFrameElement): { width: number; height: number } {
  const doc = frame.contentDocument
  return {
    width: Math.max(1, doc?.documentElement.scrollWidth ?? frame.clientWidth),
    height: Math.max(1, doc?.documentElement.scrollHeight ?? frame.clientHeight),
  }
}

/**
 * iframe 内收到的鼠标事件坐标是相对 iframe 视口的；父窗口换算函数要的是父坐标。
 * 缩放后 iframe 的布局像素比父窗口像素大，所以先乘 zoom 再加 frame 左上角。
 */
export function framePointOf(frame: HTMLIFrameElement, clientX: number, clientY: number, zoom = 1): { x: number; y: number } {
  const rect = frame.getBoundingClientRect()
  const scale = zoom > 0 ? zoom : 1
  return { x: clientX * scale + rect.left, y: clientY * scale + rect.top }
}

/**
 * 把父窗口坐标换算成 iframe 文档内的归一化坐标（含滚动偏移与缩放）。
 *
 * `zoom` 是浏览器面板的页面缩放：`getBoundingClientRect()` 返回的是缩放后的矩形，
 * 而 `docSizeOf` 读的是未缩放的文档尺寸，所以先除以 `zoom` 再对齐，落点才不会按比例漂移。
 */
export function toNormalized(frame: HTMLIFrameElement, clientX: number, clientY: number, zoom = 1): { x: number; y: number } {
  const rect = frame.getBoundingClientRect()
  const view = frame.contentWindow
  const size = docSizeOf(frame)
  const scale = zoom > 0 ? zoom : 1
  return {
    x: clamp01(((clientX - rect.left) / scale + (view?.scrollX ?? 0)) / size.width),
    y: clamp01(((clientY - rect.top) / scale + (view?.scrollY ?? 0)) / size.height),
  }
}

/** 落点上的可读上下文：命中的选择器与文本，供模型理解"批的是哪块"。 */
export function contextAt(frame: HTMLIFrameElement, clientX: number, clientY: number, zoom = 1): { selector?: string; text?: string } {
  const doc = frame.contentDocument
  if (doc === null) return {}
  const rect = frame.getBoundingClientRect()
  const scale = zoom > 0 ? zoom : 1
  const element = doc.elementFromPoint((clientX - rect.left) / scale, (clientY - rect.top) / scale)
  if (element === null) return {}
  const tag = element.tagName.toLowerCase()
  const id = element.id === '' ? '' : `#${element.id}`
  const className = typeof element.className === 'string' ? element.className.trim() : ''
  const cls = className === '' ? '' : `.${className.split(/\s+/).slice(0, 2).join('.')}`
  const text = element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 200) ?? ''
  return { selector: `${tag}${id}${cls}`.slice(0, 300), ...(text === '' ? {} : { text }) }
}

/** 两点 + 视口尺寸换算成归一化矩形。用矩形而不是两个点，落库只需一个 `box`。 */
export function normalizeBox(
  rect: { left: number; top: number; width: number; height: number },
  from: { x: number; y: number },
  to: { x: number; y: number },
  scroll: { x: number; y: number } = { x: 0, y: 0 },
): { x: number; y: number; w: number; h: number } {
  const norm = (value: number, origin: number, size: number, offset: number): number =>
    clamp01((value - origin + offset) / Math.max(1, size))
  const a = { x: norm(from.x, rect.left, rect.width, scroll.x), y: norm(from.y, rect.top, rect.height, scroll.y) }
  const b = { x: norm(to.x, rect.left, rect.width, scroll.x), y: norm(to.y, rect.top, rect.height, scroll.y) }
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }
}
