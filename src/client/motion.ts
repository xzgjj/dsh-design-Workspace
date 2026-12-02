/**
 * 浏览器侧动效工具：FLIP 重排、共享胶囊定位、减少动效检测。
 *
 * 所有函数都对"测试桩没有 DOM API"的环境做了守卫：拿不到尺寸就退化为
 * 直接切换，功能不受影响（`ANIMATION-CONTINUITY.md` §5.2）。
 */

import type { Rect } from '../shared/motion.js'

type StyleLike = { setProperty(name: string, value: string): void; removeProperty?(name: string): void }

export interface ElementLike {
  getBoundingClientRect?(): { left: number; top: number; width: number; height: number }
  offsetLeft?: number
  offsetTop?: number
  offsetWidth?: number
  offsetHeight?: number
  style?: StyleLike
}

export interface ContainerLike {
  querySelectorAll?(selector: string): ArrayLike<ElementLike>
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

function rectOf(element: ElementLike): Rect | null {
  const raw = element.getBoundingClientRect?.()
  if (raw === undefined) return null
  return { x: raw.left, y: raw.top, width: raw.width, height: raw.height }
}

/** 采集带 `data-motion-key` 的元素矩形；无 DOM API 时返回空表。 */
export function measureMap(container: ContainerLike | null | undefined, attribute = 'data-motion-key'): Map<string, Rect> {
  const map = new Map<string, Rect>()
  const nodes = container?.querySelectorAll?.(`[${attribute}]`)
  if (nodes === undefined) return map
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index]
    if (node === undefined) continue
    const key = (node as ElementLike & { getAttribute?(name: string): string | null }).getAttribute?.(attribute)
    const rect = rectOf(node)
    if (key !== undefined && key !== null && rect !== null) map.set(key, rect)
  }
  return map
}

/**
 * FLIP：量首帧 → 执行变更 → 下一帧量末帧 → 写反向位移 → 归零。
 *
 * @param container - 列表容器；必须带 `data-motion-key` 子节点。
 * @param mutate - 触发 DOM 变更的回调（通常是 setState）。
 * @param options - 减少动效与容器滚动偏移。
 */
export function runFlip(
  container: ContainerLike | null | undefined,
  mutate: () => void,
  options: { reduced?: boolean; scrollTop?: number } = {},
): void {
  const before = measureMap(container)
  mutate()
  if (options.reduced === true || before.size === 0) return

  const win = globalThis.window as WindowLike | undefined
  const nextFrame = win?.requestAnimationFrame
  if (typeof nextFrame !== 'function') return

  nextFrame(() => {
    nextFrame(() => {
      const after = measureMap(container)
      const scrollTop = options.scrollTop ?? 0
      for (const [key, from] of before) {
        const to = after.get(key)
        if (to === undefined) continue
        const target = indexOfKey(container, key)
        if (target?.style === undefined) continue
        const dx = from.x - to.x
        const dy = from.y - to.y + scrollTop
        if (dx === 0 && dy === 0) continue
        target.style.setProperty('--dsd-flip-x', `${dx}px`)
        target.style.setProperty('--dsd-flip-y', `${dy}px`)
        // 强制一次样式计算，确保反向位移先落到屏幕上，再开始归零过渡。
        void (target as ElementLike & { offsetWidth?: number }).offsetWidth
        target.style.setProperty('--dsd-flip-x', '0px')
        target.style.setProperty('--dsd-flip-y', '0px')
      }
    })
  })
}

function indexOfKey(container: ContainerLike | null | undefined, key: string): ElementLike | undefined {
  const nodes = container?.querySelectorAll?.('[data-motion-key]')
  if (nodes === undefined) return undefined
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index] as ElementLike & { getAttribute?(name: string): string | null }
    if (node?.getAttribute?.('data-motion-key') === key) return node
  }
  return undefined
}

/**
 * 把共享胶囊移到目标项上（导航、顶部标签共用）。
 *
 * 胶囊是绝对定位、脱离文档流，动 `width` 不会引起页面布局重排。
 *
 * @param pill - 胶囊节点。
 * @param target - 当前选中项。
 * @param animate - 首次挂载传 false，避免从 (0,0) 飞入。
 */
export function placePill(pill: ElementLike | null | undefined, target: ElementLike | null | undefined, animate = true): void {
  if (pill?.style === undefined || target === undefined || target === null) return
  if (typeof target.offsetLeft !== 'number' || typeof target.offsetTop !== 'number' || typeof target.offsetWidth !== 'number') return
  if (!animate) pill.style.setProperty('transition', 'none')
  pill.style.setProperty('transform', `translate(${target.offsetLeft}px, ${target.offsetTop}px)`)
  pill.style.setProperty('width', `${target.offsetWidth}px`)
  if (!animate) {
    // 下一帧恢复过渡，避免首帧定位被动画化。
    const win = globalThis.window as WindowLike | undefined
    win?.requestAnimationFrame?.(() => pill.style?.removeProperty?.('transition'))
  }
}

/** 把当前页的滚动位置记住/恢复；无 DOM API 时静默跳过。 */
export function rememberScroll(store: Map<string, number>, key: string, element: { scrollTop?: number } | null | undefined): void {
  if (element === null || element === undefined || typeof element.scrollTop !== 'number') return
  store.set(key, element.scrollTop)
}

export function restoreScroll(store: Map<string, number>, key: string, element: { scrollTop?: number } | null | undefined): void {
  if (element === null || element === undefined || typeof element.scrollTop !== 'number') return
  element.scrollTop = store.get(key) ?? 0
}
