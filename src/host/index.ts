/**
 * des-design 的 Host 半。
 *
 * P0：只挂 `/des-design/api/status` 与随插件卸载的清理钩子；P1 在同一 app 上
 * 追加工程/作品库/资产路由。启动路径只注册路由，不 await 长任务。
 *
 * 每个请求先过 `request-trust.ts` 的浏览器信任栅栏；DSH 的 web server
 * 没有鉴权，栅栏是唯一入口防线。
 */

import pkg from '../../package.json' with { type: 'json' }
import { API_PREFIX } from '../shared/contract.js'
import { createApp } from './app.js'
import { resolveConfig } from './config.js'
import { readStatusView } from './status.js'
import { registerApi } from './transport.js'
import type { FetchRegistration, WebRoute } from './transport.js'

/** 供契约测试直接引用，避免测试去碰内部文件布局。 */
export { isLoopbackHostname, isTrustedApiRequest, isTrustedWebRequest } from './request-trust.js'
export { resolveConfig, resolveDshHome } from './config.js'
export { DesDesignError, ERROR_STATUS, statusFor, toEnvelope } from './errors.js'
export { BODY_LIMIT_BYTES } from './transport.js'
export { readStatusView } from './status.js'
export { API_PREFIX, CONTRACT_VERSION, ERROR_CODES, OP_TYPES } from '../shared/contract.js'
export { applyOps } from '../shared/ops-apply.js'
export { validateOps } from '../shared/ops-validate.js'

/** apply 之前必须就绪的宿主服务。 */
export const inject = ['webServer']

interface HostContext {
  webServer?: { register(route: WebRoute): () => void }
  connection?: { fetch?: { register(spec: FetchRegistration): () => void } }
  get(name: string): unknown
  effect?(callback: () => () => void): () => void
}

/** 本阶段真正接通的能力；没接的不许先报（SPEC-P0 R-04）。 */
const CAPABILITIES = ['entry', 'status'] as const

const METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']

/**
 * 插件激活入口。
 *
 * @param ctx - 宿主上下文（`inject` 保证 webServer 已就绪）。
 * @param rawConfig - Loader 行的 config。
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const app = createApp({
    status: () =>
      readStatusView({
        services: { get: name => ctx.get(name) },
        dataDir: config.dataDir,
        capabilities: CAPABILITIES,
        packageVersion: pkg.version,
      }),
  })
  const dispose = registerApi(ctx, {
    prefix: API_PREFIX,
    methods: METHODS,
    handler: async request => app.fetch(request),
  })

  ctx.effect?.(() => () => dispose())

  console.info(`[des-design] 已激活，数据目录 ${config.dataDir}`) // ci-allow
}
