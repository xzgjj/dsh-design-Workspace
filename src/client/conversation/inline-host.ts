/**
 * 内联对话的装配（首页开始页 / 三个工位共用）。
 *
 * 组件类型只建一次：每帧新建会让 textarea 重挂并丢焦点，所以引用缓存放在调用方的
 * `useRef` 里，这里只负责"没有就建、有就复用"。
 */

import type { PanelStore } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import type { ChatClient } from './chat-client.js'
import { createInlineChat } from './inline.js'
import { bindFetch } from '../fetch.js'
import { createFilesClient } from './files.js'
import { listSkills } from './skills.js'

export interface InlineHostDeps {
 React: ReactApi
 t: Translate
 chat?: ChatClient
 store: PanelStore
 /** 非空时该工位拥有独立会话与草稿，不借首页的 draft。 */
 stationKey?: string
 /** 测试注入的 fetch；缺省时用宿主全局。 */
 fetchImpl?: FetchLike
}

/** 每工位一份草稿；页面来回切换时还在，但不与其它工位共享。 */
const STATION_DRAFTS = new Map<string, string>()

/** 当前页面即工位标识；首页/作品库不参与工位隔离。 */
function stationKeyOf(deps: InlineHostDeps): string | undefined {
 if (deps.stationKey !== undefined) return deps.stationKey
 const page = deps.store.get().page
 return page === 'home' || page === 'works' ? undefined : page
}

/** 返回可直接渲染的组件；宿主没给对话客户端时返回 null。 */
export function ensureInlineComponent(deps: InlineHostDeps, cache: { current: unknown }): unknown {
 const chat = deps.chat
 if (chat === undefined) return null
 if (cache.current === null) {
  const upstream = bindFetch(deps.fetchImpl)
  const stationKey = stationKeyOf(deps)
  cache.current = createInlineChat({
   React: deps.React,
   t: deps.t,
   chat,
   ...(stationKey === undefined ? {} : { stationKey }),
   files: createFilesClient({ fetchImpl: upstream }),
   skills: () => listSkills(upstream),
   readDraft: () => stationKey === undefined ? deps.store.get().draft : STATION_DRAFTS.get(stationKey) ?? '',
   onDraft: value => {
    if (stationKey === undefined) deps.store.setDraft(value)
    else STATION_DRAFTS.set(stationKey, value)
   },
  })
 }
 return cache.current
}
