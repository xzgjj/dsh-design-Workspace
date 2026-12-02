/**
 * 客户端内部类型：只描述宿主注入的形状，不复制宿主实现。
 *
 * 这些接口是"最小可用面"——宿主给什么，这里就声明什么；
 * 多声明一个方法就等于多一处会随宿主版本断掉的耦合。
 */

import type { ProjectSummary, StatusView } from '../shared/contract.js'

/** 宿主注入的 React 形状（只列本插件真正用到的方法）。 */
export interface ReactApi {
  createElement(type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown
  useState<T>(initial: T): [T, (next: T | ((previous: T) => T)) => void]
  useEffect(effect: () => void | (() => void), deps: unknown[]): void
  /** 共享胶囊定位需要拿到真实节点；不用 state 触发额外渲染。 */
  useRef<T>(initial: T): { current: T }
  /** 布局阶段同步指示器，避免首帧从 (0,0) 飞入。 */
  useLayoutEffect(effect: () => void | (() => void), deps: unknown[]): void
  Fragment: unknown
}

/** 宿主 fetch 的响应面：对话流只用到 ok / json / body 三样。 */
export interface FetchResponseLike {
  ok: boolean
  status: number
  json(): Promise<unknown>
  text?(): Promise<string>
  body?: {
    getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> }
  } | null
}

export type FetchLike = (
  input: string,
  init?: Record<string, unknown>,
) => Promise<FetchResponseLike>

/** 翻译函数：键 + 插值参数。 */
export type Translate = (key: string, params?: Record<string, string | number>) => string

/** 状态设置器。 */
export type Setter<T> = (next: T) => void

export interface StatusPayload {
  ok: boolean
  data?: StatusView
}

export interface ProjectsPayload {
  ok: boolean
  data?: { items: ProjectSummary[]; nextCursor: string | null }
}

export interface SlotArgs {
  name: string
  key?: string
  id?: string
  order?: number
  label?: () => string
}

export interface ClientContext {
  slots: {
    register(args: SlotArgs, component: unknown): () => void
    inject(name: string, factory: () => () => void): () => void
  }
  locale: {
    register(namespace: string, lang: string, dict: Record<string, string>): () => void
    bind(namespace: string): (key: string, params?: Record<string, string | number>) => string
  }
  effect?(callback: () => () => void): () => void
}

export interface ClientLoader {
  load(spec: { id: string; factory(require: (name: string) => unknown): ClientModule }): void
}

export interface ClientModule {
  inject?: string[]
  apply(ctx: ClientContext): void
}
