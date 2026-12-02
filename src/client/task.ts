/**
 * 工位异步任务：统一 busy 开关与失败收口。
 *
 * 视图只关心"做什么"，错误统一交给 `fail`，避免每个按钮各写一份 try/catch。
 */

import type { Setter } from './types.js'

/**
 * 执行一次异步任务。
 *
 * @param setBusy - busy 开关。
 * @param fail - 失败收口（通常写入提示）。
 * @param task - 实际请求。
 */
export async function runBusy(setBusy: Setter<boolean>, fail: (error: unknown) => void, task: () => Promise<void>): Promise<void> {
 setBusy(true)
 try {
  await task()
 } catch (error) {
  fail(error)
 } finally {
  setBusy(false)
 }
}
