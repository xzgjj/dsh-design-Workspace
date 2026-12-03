/**
 * 工位内联对话的回合渲染（与首页共用 `renderTurn` / `renderLiveTurn`）。
 *
 * 单独一层的原因：`inline.ts` 已经有会话状态机与输入器两件事，再塞渲染就会超长；
 * 这里只做「历史回合 + 实时回合」的列表拼装，不读状态、不发请求。
 */

import type { TurnView } from '../../shared/chat-view.js'
import type { ReactApi, Translate } from '../types.js'
import type { LiveView } from './live.js'
import { renderLiveTurn, renderTurn } from './render-turn.js'

/** 渲染依赖。 */
export interface InlineViewDeps {
  React: ReactApi
  t: Translate
}

/**
 * 一屏回合：历史带过程链，实时回合追加在末尾。
 *
 * @param deps - React 与翻译。
 * @param group - `createActivityGroup` 建好的组件（两侧共用同一个）。
 * @param turns - 已落地的回合。
 * @param live - 实时回合。
 * @param hint - 运行期单行提示。
 * @returns 可直接展开进容器的子节点。
 */
export function renderInlineRows(
  deps: InlineViewDeps,
  group: unknown,
  turns: TurnView[],
  live: LiveView,
  hint: string,
): unknown[] {
  const rows = turns.map(turn => renderTurn(deps, group, turn))
  const hasLive = live.startedAt !== 0 || live.text !== '' || live.rows.length > 0
  if (hasLive) rows.push(renderLiveTurn(deps, group, live.rows, live.text, hint))
  return rows
}
