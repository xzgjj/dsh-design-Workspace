/**
 * 会话记忆（P18）：让首页与四个工位各自回到自己的会话。
 *
 * 只存 conversationId，不存消息正文；读不到或宿主已删除时由调用方回退。
 * localStorage 不可用（测试 / 隐私窗口）时退化成进程内 Map，行为一致。
 */

const PREFIX = 'des-design:conversation:'
const FALLBACK = new Map<string, string>()

function storage(): Storage | null {
 try {
  return typeof localStorage === 'undefined' ? null : localStorage
 } catch {
  return null
 }
}

/** 读取某个入口上次使用的会话 id；没有则返回空串。 */
export function recallConversation(key: string): string {
 const store = storage()
 if (store === null) return FALLBACK.get(key) ?? ''
 try {
  return store.getItem(`${PREFIX}${key}`) ?? ''
 } catch {
  return FALLBACK.get(key) ?? ''
 }
}

/** 记住某个入口当前会话；空 id 表示清空。 */
export function rememberConversation(key: string, id: string): void {
 FALLBACK.set(key, id)
 const store = storage()
 if (store === null) return
 try {
  if (id === '') store.removeItem(`${PREFIX}${key}`)
  else store.setItem(`${PREFIX}${key}`, id)
 } catch {
  // 存储被禁用时进程内 Map 已经兜底，界面不需要因此报错。
 }
}
