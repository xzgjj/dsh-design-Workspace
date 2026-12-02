/**
 * des-design 的 Host 半（第一步：入口与状态）。
 *
 * 本步只挂两条东西：`/des-design/api/status` 与随插件卸载的清理钩子。
 * 引擎、对话、工程仓储都还没接，`engine.ok` 恒为 false，前端据此显示"未接入"。
 *
 * 每个请求先过 `request-trust.ts` 的浏览器信任栅栏；DSH 的 web server
 * 没有鉴权，栅栏是唯一入口防线。
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'

import pkg from '../../package.json' with { type: 'json' }
import {
  API_PREFIX,
  ADAPTER_VERSION,
  CONTRACT_VERSION,
  type Envelope,
  type ErrorCode,
  type ModelSelection,
  type StatusView,
} from '../shared/contract.js'
import { isTrustedApiRequest } from './request-trust.js'

/** 供契约测试直接引用，避免测试去碰内部文件布局。 */
export { isLoopbackHostname, isTrustedApiRequest } from './request-trust.js'

/** apply 之前必须就绪的宿主服务。 */
export const inject = ['webServer']

interface WebRoute {
  kind: 'prefix' | 'exact' | 'fallback'
  path: string
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
}

interface DefaultModelLike {
  currentSelection(): ModelSelection | null
}

interface HostContext {
  webServer: {
    register(route: WebRoute): () => void
  }
  get(name: 'agentDefaultModel'): DefaultModelLike | undefined
  get(name: 'agents'): unknown
  effect?(callback: () => () => void): () => void
}

interface DesDesignConfig {
  /** 作品根目录；缺省 `$DSH_HOME/des-design`。 */
  dataDir: string
}

/**
 * 解析插件配置。
 *
 * @param raw - Loader 行里的 config；未知键忽略。
 * @returns 带默认值、可直接使用的配置。
 */
export function resolveConfig(raw: Record<string, unknown> | undefined): DesDesignConfig {
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const dataDir =
    typeof raw?.dataDir === 'string' && raw.dataDir.trim() !== ''
      ? raw.dataDir
      : join(dshHome, 'des-design')
  return { dataDir }
}

/** 组装 `StatusView`，不触碰磁盘（本步没有需要读的状态）。 */
function readStatus(ctx: HostContext): StatusView {
  const selection = (() => {
    try {
      return ctx.get('agentDefaultModel')?.currentSelection() ?? null
    } catch {
      // 默认模型服务可选：读不到就是"未配置"，不应让状态接口失败。
      return null
    }
  })()

  return {
    app: 'des-design',
    packageVersion: pkg.version,
    contractVersion: CONTRACT_VERSION,
    adapterVersion: ADAPTER_VERSION,
    engine: { ok: false, root: null, packageVersion: null },
    agent: { available: ctx.get('agents') !== undefined },
    model: { current: selection },
    capabilities: ['entry', 'status'],
  }
}

function sendJson<T>(res: ServerResponse, statusCode: number, body: Envelope<T>): void {
  res.statusCode = statusCode
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(body))
}

function fail(res: ServerResponse, statusCode: number, code: ErrorCode, message: string): void {
  sendJson(res, statusCode, { ok: false, error: { code, message } })
}

/**
 * 生成 `/des-design/api` 的 handler。
 *
 * 路由只有 `GET /status`；其余路径 404，方法不对 405。任何未预期异常
 * 在边界转成 500，并打一条带栈的日志（不吞错）。
 */
export function createHandler(ctx: HostContext) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    if (!isTrustedApiRequest(req)) {
      fail(res, 403, 'FORBIDDEN', '请求未通过本机信任栅栏')
      return
    }

    const pathname = (() => {
      try {
        return new URL(req.url ?? '/', 'http://localhost').pathname
      } catch {
        return '/'
      }
    })()

    if (pathname !== `${API_PREFIX}/status`) {
      fail(res, 404, 'NOT_FOUND', `没有这个接口：${pathname}`)
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD')
      fail(res, 405, 'METHOD_NOT_ALLOWED', `${req.method ?? '未知方法'} 不被支持`)
      return
    }

    try {
      sendJson(res, 200, { ok: true, data: readStatus(ctx) })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('[des-design] /status 失败:', error)
      fail(res, 500, 'INTERNAL', message)
    }
  }
}

/**
 * 插件激活入口。
 *
 * @param ctx - 宿主上下文（必须已提供 `webServer`）。
 * @param rawConfig - Loader 行的 config。
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const handler = createHandler(ctx)
  const disposers: Array<() => void> = [
    ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler }),
  ]

  ctx.effect?.(() => () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // 卸载阶段重复释放是安全的：路由已经不存在，再注册/再释放都不会生效。
      }
    }
    disposers.length = 0
  })

  console.info(`[des-design] 已激活，数据目录 ${config.dataDir}`) // ci-allow
}
