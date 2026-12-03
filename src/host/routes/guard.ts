/**
 * 方法栅栏：每条路由都要给"路径存在但方法不对"一个明确的 405。
 *
 * 抽成一处是为了让路由表读起来只有"注册 + 栅栏"两行，
 * 也避免每个文件各写一遍闭包。
 */

import type { Hono } from 'hono'
import { methodNotAllowed } from '../http.js'

/** 为同一路径登记兜底：允许的方法写在 `allowed` 里（如 `'GET, HEAD'`）。 */
export function guardMethod(app: Hono, path: string, allowed: string): void {
 app.all(path, () => methodNotAllowed(allowed))
}
