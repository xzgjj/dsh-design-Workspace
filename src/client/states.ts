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

import type { ReactApi, Translate } from './types.js'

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

export interface StateBlockOptions {
  emptyTitle?: string
  emptyBody?: string
  emptyAction?: { label: string; onClick: () => void }
  degradedBody?: string
}

const TITLE_KEYS: Record<Exclude<ScreenState, 'ready'>, string> = {
  loading: 'state.loading.title',
  empty: 'state.empty.title',
  error: 'state.error.title',
  degraded: 'state.degraded.title',
}

/**
 * 状态块组件：只渲染非 ready 态；ready 时返回 null，由页面自己画内容。
 *
 * @param React - 宿主注入的 React。
 * @param t - 翻译。
 */
export function createStateBlock(React: ReactApi, t: Translate) {
  return function StateBlock(props: { state: ScreenState; message?: string; options?: StateBlockOptions }): unknown {
    const { state, message } = props
    if (state === 'ready') return null
    const options = props.options ?? {}
    const title = t(TITLE_KEYS[state])
    const body = state === 'error'
      ? message ?? ''
      : state === 'empty'
        ? options.emptyBody ?? ''
        : state === 'degraded'
          ? options.degradedBody ?? message ?? ''
          : ''
    const action = state === 'empty' ? options.emptyAction : undefined
    return React.createElement(
      'div',
      { className: 'dsd-state', 'data-state': state, role: state === 'error' ? 'alert' : 'status' },
      React.createElement('span', { className: 'dsd-state-dot', 'aria-hidden': true }),
      React.createElement('h3', { className: 'dsd-state-title' }, state === 'empty' ? options.emptyTitle ?? title : title),
      body === '' ? null : React.createElement('p', { className: 'dsd-state-body' }, body),
      action === undefined
        ? null
        : React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: action.onClick }, action.label),
    )
  }
}
