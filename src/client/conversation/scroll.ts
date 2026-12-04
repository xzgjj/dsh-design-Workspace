/**
 * 消息流跟随（P18）。
 *
 * 只在用户仍停在底部时自动跟随流式输出；用户主动往上翻历史时暂停，
 * 回到底部附近再恢复。纯函数，便于单测，不碰 DOM。
 */

/** 判定"仍在底部"的容差（px）：留一点余量，触底吸附更自然。 */
export const FOLLOW_THRESHOLD = 24

/**
 * 判断当前滚动位置是否应继续自动跟随。
 *
 * @param scrollTop - 当前滚动偏移。
 * @param scrollHeight - 内容总高度。
 * @param clientHeight - 视口高度。
 * @param threshold - 距底部容差，默认 24px。
 */
export function isNearBottom(scrollTop: number, scrollHeight: number, clientHeight: number, threshold = FOLLOW_THRESHOLD): boolean {
  return scrollHeight - clientHeight - scrollTop <= threshold
}

/** 自动跟随的目标位置：内容底部。 */
export function bottomOf(scrollHeight: number): number {
  return scrollHeight
}

/** 对话实际滚动的节点；工位的消息流会在页面里自然长高，真正的滚动条属于外层。 */
export interface ScrollNode {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  scrollTo?: (options: { top: number; behavior?: 'smooth' | 'auto' }) => void
  addEventListener?: (type: string, listener: () => void) => void
  removeEventListener?: (type: string, listener: () => void) => void
}

/** 从内层消息流向上找最近的滚动容器；找不到时返回空，调用方跳过滚动。 */
export function scrollNodeOf(start: unknown): ScrollNode | null {
  let node = start as (ScrollNode & { parentElement?: ScrollNode | null }) | null
  while (node !== null) {
    if (node.scrollHeight > node.clientHeight + 1) {
      const view = typeof getComputedStyle === 'function'
        ? getComputedStyle(node as unknown as Element)
        : null
      if (view === null || /(auto|scroll|overlay)/.test(view.overflowY)) return node
    }
    node = node.parentElement ?? null
  }
  return null
}
