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
 /** 测试注入的 fetch；缺省时用宿主全局。 */
 fetchImpl?: FetchLike
}

/** 返回可直接渲染的组件；宿主没给对话客户端时返回 null。 */
export function ensureInlineComponent(deps: InlineHostDeps, cache: { current: unknown }): unknown {
 const chat = deps.chat
 if (chat === undefined) return null
 if (cache.current === null) {
  const upstream = bindFetch(deps.fetchImpl)
  cache.current = createInlineChat({
   React: deps.React,
   t: deps.t,
   chat,
   files: createFilesClient({ fetchImpl: upstream }),
   skills: () => listSkills(upstream),
   readDraft: () => deps.store.get().draft,
   onDraft: value => deps.store.setDraft(value),
   onNew: () => deps.store.setNewOpen(true),
   newLabel: deps.t('start.new'),
  })
 }
 return cache.current
}
