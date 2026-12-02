/**
 * des-design 的 Host 半。
 *
 * P0：入口 + `/status`；P1 在同一 app 上追加工程、作品库、示例与资产路由。
 * 启动路径只注册路由、跑一次迁移与 GC，不 await 长任务。
 *
 * 每个请求先过 `request-trust.ts` 的浏览器信任栅栏；DSH 的 web server
 * 没有鉴权，栅栏是唯一入口防线。
 */

import pkg from '../../package.json' with { type: 'json' }
import { API_PREFIX } from '../shared/contract.js'
import { createApp } from './app.js'
import { resolveConfig, resolveDshHome } from './config.js'
import { readStatusView } from './status.js'
import { registerApi } from './transport.js'
import type { FetchRegistration, WebRoute } from './transport.js'
import { gcDataDir } from './storage/gc.js'
import { migrateSources } from './services/migrate.js'
import { ProjectService } from './services/projects.js'
import { LibraryService } from './services/library.js'
import { registerProjectRoutes } from './routes/projects.js'
import { registerLibraryRoutes } from './routes/library.js'
import { registerMiscRoutes } from './routes/misc.js'

/** 供契约/集成测试直接引用，避免测试去碰内部文件布局。 */
export { createApp } from './app.js'
export { isLoopbackHostname, isTrustedApiRequest, isTrustedWebRequest } from './request-trust.js'
export { resolveConfig, resolveDshHome } from './config.js'
export { DesDesignError, ERROR_STATUS, statusFor, toEnvelope } from './errors.js'
export { BODY_LIMIT_BYTES } from './transport.js'
export { readStatusView } from './status.js'
export { API_PREFIX, CONTRACT_VERSION, ERROR_CODES, OP_TYPES } from '../shared/contract.js'
export { applyOps } from '../shared/ops-apply.js'
export { validateOps } from '../shared/ops-validate.js'
export { ProjectService } from './services/projects.js'
export { LibraryService } from './services/library.js'
export { migrateSources } from './services/migrate.js'
export { gcDataDir } from './storage/gc.js'
export { readAsset, listExamples } from './services/assets.js'
export { createProject, readProject, applyProjectOps, undoProject, restoreProject, recoverProject, listHistory } from './repository/project-repo.js'
export { listIndex, upsertIndex, countIndex } from './repository/index-repo.js'
export { addLibraryItem, listLibrary, relinkLibraryItem } from './repository/library-repo.js'
export { isSafeRelativePath, resolveInside, ensureInside, safeFileName, projectPath } from './storage/paths.js'

/** apply 之前必须就绪的宿主服务。 */
export const inject = ['webServer']

interface HostContext {
  webServer?: { register(route: WebRoute): () => void }
  connection?: { fetch?: { register(spec: FetchRegistration): () => void } }
  get(name: string): unknown
  effect?(callback: () => () => void): () => void
}

/** 本阶段真正接通的能力；没接的不许先报（SPEC-P0 R-04）。 */
const CAPABILITIES = ['entry', 'status', 'projects', 'library', 'assets', 'examples'] as const

const METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']

/**
 * 装配带数据路由的 app（Host 与测试共用，避免两套挂载）。
 *
 * @param dataDir - 数据根。
 * @param status - 状态读取函数。
 */
export function createDataApp(dataDir: string, status: () => Promise<import('../shared/contract.js').StatusView>) {
  const projects = new ProjectService(dataDir)
  const library = new LibraryService(dataDir)
  return createApp({
    status,
    attach: instance => {
      registerProjectRoutes(instance, projects)
      registerLibraryRoutes(instance, library)
      registerMiscRoutes(instance, dataDir)
    },
  })
}

/**
 * 插件激活入口。
 *
 * @param ctx - 宿主上下文（`inject` 保证 webServer 已就绪）。
 * @param rawConfig - Loader 行的 config。
 */
export function apply(ctx: HostContext, rawConfig?: Record<string, unknown>): void {
  const config = resolveConfig(rawConfig)
  const app = createDataApp(config.dataDir, () => readStatusView({
    services: { get: name => ctx.get(name) },
    dataDir: config.dataDir,
    capabilities: CAPABILITIES,
    packageVersion: pkg.version,
  }))
  const dispose = registerApi(ctx, {
    prefix: API_PREFIX,
    methods: METHODS,
    handler: async request => app.fetch(request),
  })

  ctx.effect?.(() => () => dispose())

  const dshHome = resolveDshHome()
  void migrateSources(config.dataDir, dshHome)
    .then(report => {
      if (report.entries.length > 0) console.info(`[des-design] 迁移 ${report.success}/${report.skipped}/${report.failed}`) // ci-allow
    })
    .catch(error => console.error('[des-design] 迁移失败:', error))
  void gcDataDir(config.dataDir).catch(error => console.error('[des-design] GC 失败:', error))

  console.info(`[des-design] 已激活，数据目录 ${config.dataDir}`) // ci-allow
}

