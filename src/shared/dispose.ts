/**
 * 统一解绑：注册了多个 dispose 回调的地方都这么收尾。
 *
 * 单个解绑失败不能拖累其余解绑，否则一个坏插件会让整个面板卸载不干净；
 * 这里显式吞掉单次异常并写注释说明为什么安全 —— 解绑失败时对象已经不用了，
 * 继续解绑剩下的才是正确行为。
 */

export function runDisposers(disposers: ReadonlyArray<() => void>): void {
 for (const dispose of disposers) {
  try {
   dispose()
  } catch {
   // 单次解绑失败不影响其余解绑；对象即将弃用，没有更好的处理方式。
  }
 }
}
