/**
 * 对话工作台：直接渲染 vendor 的 dsh-rea `createWorkbench`，不自绘任何对话控件。
 *
 * 只做两件载体适配（实现见 `prefix.ts`，可单测）：
 * 1. `fetchImpl` 前缀改写：rea 的 client 以 `/rea/api/*` 为根，插件挂在
 *    `/des-design/api/rea/*`；
 * 2. 文案：优先用 rea 自带的中文字典，缺失键回落到本插件命名空间，
 *    避免出现裸 key。
 *
 * 组件实例由 `createWorkbench` 持有自己的 React 状态；这里不包任何状态机，
 * 页面切换不重建 session（重挂时会回到最近一次会话，与 rea 行为一致）。
 */

import { createWorkbench } from '../../vendor/rea/client/components.js'
import { WORKBENCH_CSS } from '../../vendor/rea/client/styles.js'
import { createPrefixedFetch, createTranslate } from './prefix.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'

/** 对话页依赖：React 与宿主 fetch 由入口注入，翻译走插件命名空间。 */
export interface ConversationDeps {
  React: ReactApi
  t: Translate
  fetchImpl?: FetchLike | undefined
}

/**
 * 创建对话页组件。
 *
 * @param deps - React、翻译与可选 fetch（测试注入）。
 * @returns React 组件（FC），由整页面板放在 `home` 页。
 */
export function createConversationPage(deps: ConversationDeps): unknown {
  const upstream: FetchLike =
    deps.fetchImpl ?? ((input: string, init?: Record<string, unknown>) => (globalThis.fetch as unknown as FetchLike)(input, init))
  return createWorkbench(deps.React as never, {
    fetchImpl: createPrefixedFetch(upstream) as never,
    t: createTranslate(deps.t) as never,
  })
}

/** 工作台样式与插件主题一起注入；两套类名（`drea-` / `dsd-`）互不覆盖。 */
export const CONVERSATION_CSS = WORKBENCH_CSS
