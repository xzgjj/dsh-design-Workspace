/**
 * 浏览器 fetch 绑定（B-01 回归）。
 *
 * 原生 `fetch` 是 `Window` 上的方法，脱离 `window` 调用会抛
 * `Failed to execute 'fetch' on 'Window': Illegal invocation`。
 * 插件把 fetch 存进 deps 对象后，`deps.fetchImpl(...)` 的接收者变成 deps 本身，
 * 浏览器据此判定调用非法。
 *
 * 因此在入口处绑定一次，之后所有调用方拿到的都是普通函数：
 * 接收者固定为 `globalThis`，挂到任何对象上再调用都不会改变。
 */

import type { FetchLike } from './types.js'

/**
 * 把任意 fetch 归一成"可直接调用"的函数。
 *
 * - 有注入的 fetch（宿主或测试）时包装它，不改其语义；
 * - 没有注入时取 `globalThis.fetch`；
 * - 环境完全没有 fetch 时返回一个明确拒绝的函数，而不是在调用点抛 TypeError。
 *
 * @param source - 宿主注入或测试注入的 fetch；缺省用全局 fetch。
 * @returns 接收者已固定的 fetch。
 */
export function bindFetch(source?: FetchLike): FetchLike {
  const native = source ?? (globalThis as { fetch?: FetchLike }).fetch
  if (native === undefined) {
    return () => Promise.reject(new Error('this environment does not provide fetch'))
  }
  // 关键：用 call 固定接收者。直接 `native(input)` 在浏览器里仍是非法调用。
  return (input, init) => native.call(globalThis, input, init)
}
