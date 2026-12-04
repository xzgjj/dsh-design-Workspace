/**
 * 把网页预览页签注册进 better-sidebar（P7 接线层）。
 *
 * better-sidebar 通过 cordis 上下文发布 `ctx.betterSidebar`；本插件只依赖
 * 其中两个方法（`registerTab` / `openTab`），缺失时整段静默降级——
 * 右侧栏不可用不应该阻断设计台本身的其它页面。
 *
 * 不改 better-sidebar 源码：注册的 `component` 就是我们自己的预览组件。
 */

import type { ReactApi, Translate, FetchLike, ClientContext } from '../types.js'
import type { AnnotationDispatchPort } from './ports.js'
import { createWebPreviewTab, type PreviewTabProps } from './preview-tab.js'
import { projectPagePath } from '../../shared/api-paths.js'

/** 页签类型 id；与插件命名保持同一前缀，避免与内置类型抢名字。 */
export const PREVIEW_TAB_ID = 'des-design:web'

/** better-sidebar 服务的最小面（只声明本插件用到的两个方法）。 */
export interface SidebarServiceLike {
  registerTab(descriptor: {
    id: string
    title: string | (() => string)
    description?: string | (() => string)
    order?: number
    single?: boolean
    dedupeKey?: (tab: { path?: string; meta?: unknown }) => string | undefined
    component: (props: PreviewTabProps) => unknown
  }): () => void
  openTab(seed: {
    type: string
    title?: string
    url?: string
    path?: string
    id?: string
    meta?: unknown
  }, scope?: unknown): void
}

/** 从客户端上下文取服务；类型未声明，只做一次窄化。 */
export function readSidebar(ctx: ClientContext): SidebarServiceLike | null {
  // cordis 允许 `ctx.get(name)` 读取未 inject 的服务；属性访问在未注入时可能抛错，
  // 所以优先 get，读不到再试属性（部分宿主只暴露属性）。
  const getter = (ctx as unknown as { get?: (name: string) => unknown }).get
  let candidate: unknown
  try {
    candidate = typeof getter === 'function' ? getter('betterSidebar') : (ctx as unknown as { betterSidebar?: unknown }).betterSidebar
  } catch {
    // 宿主未注入该服务时读取会抛错；右侧栏不可用属于可选能力。
    return null
  }
  const service = candidate as SidebarServiceLike | undefined
  return service !== undefined && typeof service.registerTab === 'function' && typeof service.openTab === 'function'
    ? service
    : null
}

/** 打开网页预览需要的参数。 */
export interface PreviewRequest {
  projectId: string
  page?: string
  title?: string
  /** 页面直出地址；缺省按工程与页面拼。 */
  url?: string
  /** 内联页面（示例页）：有值时页签用 srcdoc，不再请求页面路由。 */
  html?: string
}

/** 页面直出 URL：同源 iframe 直接加载。 */
export function previewUrlOf(request: PreviewRequest): string {
  const page = request.page ?? 'page.html'
  return projectPagePath(request.projectId, page)
}

/**
 * 注册预览页签类型。
 *
 * @param ctx - 客户端上下文。
 * @param deps - React / 翻译 / fetch。
 * @returns 解绑函数；服务缺失时返回空函数。
 */
export function registerWebPreview(ctx: ClientContext, deps: { React: ReactApi; t: Translate; fetchImpl: FetchLike; dispatch?: AnnotationDispatchPort }): () => void {
  const sidebar = readSidebar(ctx)
  if (sidebar === null) return () => {}
  const component = createWebPreviewTab({ React: deps.React, t: deps.t, fetchImpl: deps.fetchImpl, ...(deps.dispatch === undefined ? {} : { dispatch: deps.dispatch }) })
  return sidebar.registerTab({
    id: PREVIEW_TAB_ID,
    title: () => deps.t('web.tab.title'),
    description: () => deps.t('web.tab.description'),
    order: 40,
    // 同一工程同一页只保留一个页签；换工程则各开一个。
    dedupeKey: tab => {
      const meta = tab.meta as { projectId?: unknown; page?: unknown } | undefined
      const projectId = typeof meta?.projectId === 'string' ? meta.projectId : ''
      const page = typeof meta?.page === 'string' ? meta.page : 'page.html'
      return `${projectId}:${page}`
    },
    component,
  })
}

/**
 * 在右侧栏打开（或聚焦）网页预览页签。
 *
 * @returns 是否真的调用了服务；false 表示宿主没有右侧栏。
 */
export function openWebPreview(ctx: ClientContext, request: PreviewRequest): boolean {
  const sidebar = readSidebar(ctx)
  if (sidebar === null) return false
  sidebar.openTab({
    type: PREVIEW_TAB_ID,
    title: request.title ?? '网页预览',
    url: request.url ?? previewUrlOf(request),
    meta: {
      projectId: request.projectId,
      page: request.page ?? 'page.html',
      ...(request.html === undefined ? {} : { html: request.html }),
    },
  })
  return true
}
