/**
 * 浏览器侧动效工具：共享胶囊定位、减少动效检测。
 *
 * 所有函数都对"测试桩没有 DOM API"的环境做了守卫：拿不到尺寸就退化为
 * 直接切换，功能不受影响（`ANIMATION-CONTINUITY.md` §5.2）。
 */

type StyleLike = { setProperty(name: string, value: string): void; removeProperty?(name: string): void }

export interface ElementLike {
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number }
  offsetLeft?: number
  offsetTop?: number
  offsetWidth?: number
  offsetHeight?: number
  style?: StyleLike
}

export interface WindowLike {
  matchMedia?(query: string): { matches: boolean }
  requestAnimationFrame?(callback: () => void): number
}

/** 系统是否要求减少动态效果；宿主无 `matchMedia` 时按"不减少"。 */
export function prefersReduced(win: WindowLike | undefined = globalThis.window as WindowLike | undefined): boolean {
  try {
    return win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
  } catch {
    // 测试桩或旧宿主可能没有 matchMedia；读不到就按常规动效处理。
    return false
  }
}

/**
 * 把共享胶囊移到目标项上（导航、顶部标签共用）。
 *
 * 胶囊是绝对定位、脱离文档流，动 `width`/`height` 不会引起页面布局重排。
 * 没有目标项（该组未选中）时把胶囊隐藏，不能留一枚 0 宽的指示条在组里：
 * 那会被看成一条悬空的黑色括号。
 *
 * @param pill - 胶囊节点。
 * @param target - 当前选中项；`null` 表示该组无选中项。
 * @param animate - 首次挂载传 false，避免从 (0,0) 飞入。
 * @param matchHeight - 是否连高度一起贴合目标（导航项用 true，2px 下划线不能传 true）。
 */
export function placePill(
  pill: ElementLike | null | undefined,
  target: ElementLike | null | undefined,
  animate = true,
  matchHeight = false,
): void {
  if (pill?.style === undefined) return
  if (target === undefined || target === null) {
    pill.style.setProperty('visibility', 'hidden')
    return
  }
  if (typeof target.offsetLeft !== 'number' || typeof target.offsetTop !== 'number' || typeof target.offsetWidth !== 'number') return
  // 目标还没布局（宽 0）时保持原位，别把胶囊缩成 0 宽。
  if (target.offsetWidth <= 0) return
  if (matchHeight && typeof target.offsetHeight !== 'number') return
  if (!animate) pill.style.setProperty('transition', 'none')
  pill.style.setProperty('visibility', 'visible')
  pill.style.setProperty('transform', `translate(${target.offsetLeft}px, ${target.offsetTop}px)`)
  pill.style.setProperty('width', `${target.offsetWidth}px`)
  if (matchHeight && typeof target.offsetHeight === 'number') pill.style.setProperty('height', `${target.offsetHeight}px`)
  if (!animate) {
    // 下一帧恢复过渡，避免首帧定位被动画化。
    const win = globalThis.window as WindowLike | undefined
    win?.requestAnimationFrame?.(() => pill.style?.removeProperty?.('transition'))
  }
}
