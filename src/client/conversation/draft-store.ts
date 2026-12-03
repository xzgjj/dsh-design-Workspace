/**
 * 工位草稿仓储（station drafts）。
 *
 * 草稿必须跨页面切换保留，但不能只写模块级 Map：受控 textarea 依赖 React 状态，
 * 外部写入（示例卡、技能插入、切换工位）需要通知组件，否则输入会回弹或看不到填充。
 *
 * 这里只做"按工位键读写 + 订阅"，不依赖 React / DOM，首页草稿仍归 PanelStore。
 */

const drafts = new Map<string, string>()
const listeners = new Set<(station: string, value: string) => void>()

/** 读取某工位草稿；没有就是空串。 */
export function readStationDraft(station: string): string {
  return drafts.get(station) ?? ''
}

/** 写入某工位草稿；值未变化时不通知，避免无意义重渲染。 */
export function writeStationDraft(station: string, value: string): void {
  if (readStationDraft(station) === value) return
  drafts.set(station, value)
  for (const listener of listeners) listener(station, value)
}

/**
 * 订阅草稿变化。
 *
 * @returns 取消订阅函数。
 */
export function subscribeStationDraft(listener: (station: string, value: string) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 测试用：清空仓储，避免用例互相污染。 */
export function resetStationDrafts(): void {
  drafts.clear()
}
