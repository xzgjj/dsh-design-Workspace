/**
 * 五态（S4）：真实数据 / 空 / 加载 / 错误 / 降级。
 *
 * 判定顺序写死，避免各页面自己解释"加载中但有旧数据算哪一态"：
 * 1. 有 error → error（错误优先于旧数据，不然用户以为数据是新的）
 * 2. loading 且没有数据 → loading
 * 3. degraded 非空 → degraded（能看但缺件，必须显式说缺什么）
 * 4. 数据为空 → empty
 * 5. 其余 → ready
 */

export type ScreenState = 'loading' | 'empty' | 'error' | 'degraded' | 'ready'

export interface ScreenInput {
  loading?: boolean
  error?: string | null
  hasData?: boolean
  degraded?: string[] | null
}

/** 纯函数：给任意页面算同一套状态。 */
export function screenState(input: ScreenInput): ScreenState {
  if (input.error !== null && input.error !== undefined && input.error !== '') return 'error'
  if (input.loading === true && input.hasData !== true) return 'loading'
  if (input.hasData === false) return 'empty'
  if (input.degraded !== null && input.degraded !== undefined && input.degraded.length > 0) return 'degraded'
  return 'ready'
}
