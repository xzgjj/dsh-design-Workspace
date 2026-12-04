/**
 * 画面缩比公式（P27-7）：舞台高度封顶后，宽度必须按比例回缩，否则 16:9 会被压扁。
 *
 * 单位约定：`stageBox` 收的是 CSS 像素，返回整数像素；`scroll` 表示外层要不要出滚动条。
 * 最小可排版尺寸 1080×640 是硬下限——比它窄时舞台不再缩，改为外层横向滚动。
 */

/** 舞台高度上限（视口高度百分比）。与 CSS 的 62vh 同源，只在这里定义一次。 */
export const STAGE_HEIGHT_CAP_VH = 62

/** 最小可排版尺寸：窄于此不缩版式，外层滚动。 */
export const MIN_LAYOUT = { width: 1080, height: 640 } as const

/** 解析画幅；无法解析时按 16:9，避免 NaN 传到样式里。 */
export function ratioOf(aspect: string): number {
  const matched = /^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/.exec(aspect)
  if (matched === null) return 16 / 9
  const w = Number(matched[1])
  const h = Number(matched[2])
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return 16 / 9
  return w / h
}

/**
 * 高度封顶时舞台允许的最大宽度，写成 CSS `calc()` 表达式。
 *
 * @param aspect - 画幅，例如 `16:9`。
 */
export function stageMaxWidthExpr(aspect = '16:9'): string {
  return `calc(${STAGE_HEIGHT_CAP_VH}vh * ${ratioOf(aspect).toFixed(4)})`
}

export interface StageBox {
  width: number
  height: number
  /** 容器窄于最小可排版宽度：舞台保持 1080 宽，外层滚动。 */
  scroll: boolean
}

/**
 * 算舞台尺寸：先按可用宽度铺满，再被视口高度上限压回来。
 *
 * @param containerWidth - 可用宽度（CSS 像素）。
 * @param aspect - 画幅。
 * @param viewportHeight - 视口高度（CSS 像素）。
 */
export function stageBox(containerWidth: number, aspect: string, viewportHeight: number): StageBox {
  const ratio = ratioOf(aspect)
  const scroll = containerWidth < MIN_LAYOUT.width
  const width = Math.max(MIN_LAYOUT.width, Math.floor(containerWidth))
  const cappedHeight = Math.max(1, Math.floor((viewportHeight * STAGE_HEIGHT_CAP_VH) / 100))
  const naturalHeight = Math.round(width / ratio)
  if (naturalHeight <= cappedHeight) return { width, height: naturalHeight, scroll }
  return { width: Math.max(1, Math.round(cappedHeight * ratio)), height: cappedHeight, scroll }
}
