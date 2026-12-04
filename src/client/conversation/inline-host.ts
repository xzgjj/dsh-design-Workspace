/**
 * 内联对话的装配（首页开始页 / 四个工位共用）。
 *
 * 组件类型只建一次：每帧新建会让 textarea 重挂并丢焦点，所以引用缓存放在调用方的
 * `useRef` 里，这里只负责“没有就建、有就复用”。
 *
 * 草稿读写走仓储：工位用 `draft-store`，首页用 `PanelStore`；两边都提供订阅，
 * 组件因此能在示例卡/技能插入后同步，而不是只在挂载时读一次。
 */

import type { PanelStore } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import type { ChatClient } from './chat-client.js'
import { createInlineChat } from './inline.js'
import { bindFetch } from '../fetch.js'
import { createFilesClient } from './files.js'
import { createQuestionsClient } from './questions.js'
import { readStationDraft, subscribeStationDraft, writeStationDraft } from './draft-store.js'
import { fetchSkills } from './skills.js'

export interface InlineHostDeps {
  React: ReactApi
  t: Translate
  chat?: ChatClient
  store: PanelStore
  /** 非空时该工位拥有独立会话与草稿，不借首页的 draft。 */
  stationKey?: string
  /** 新会话绑定的工作区；网页工程传项目目录，其余工位不传。 */
  workspace?: string
  /** 测试注入的 fetch；缺省时用宿主全局。 */
  fetchImpl?: FetchLike
  /** 工具建好工程后回调（P33）：工位据此切到工作台。 */
  onProject?: (id: string, kind: 'ppt' | 'page' | 'card' | 'text') => void
}

/** 当前页面即工位标识；首页/作品库不参与工位隔离。 */
function stationKeyOf(deps: InlineHostDeps): string | undefined {
  if (deps.stationKey !== undefined) return deps.stationKey
  const page = deps.store.get().page
  return page === 'home' || page === 'works' ? undefined : page
}

/** 技能置顶用的落点：只有四个工位参与，其余（画布等）按缺省顺序。 */
function skillStationOf(key: string | undefined): 'page' | 'ppt' | 'card' | 'text' | undefined {
  if (key === undefined) return undefined
  if (key.startsWith('page:')) return 'page'
  if (key === 'page' || key === 'ppt' || key === 'card' || key === 'text') return key
  return undefined
}

/** 组件类型缓存的身份标签：同一份 cache 换工位时必须重建，否则草稿读的是上一页。 */
const componentKeys = new WeakMap<object, string>()

/** 返回可直接渲染的组件；宿主没给对话客户端时返回 null。 */
export function ensureInlineComponent(deps: InlineHostDeps, cache: { current: unknown }): unknown {
  const chat = deps.chat
  if (chat === undefined) return null
  const stationKey = stationKeyOf(deps)
  const skillStation = skillStationOf(stationKey)
  const key = `${stationKey ?? ''}|${deps.workspace ?? ''}`
  const cached = cache.current
  if (cached !== null && componentKeys.get(cached as object) !== key) cache.current = null
  if (cache.current === null) {
    const upstream = bindFetch(deps.fetchImpl)
    const readDraft = (): string =>
      stationKey === undefined ? deps.store.get().draft : readStationDraft(stationKey)
    const writeDraft = (value: string): void => {
      if (stationKey === undefined) deps.store.setDraft(value)
      else writeStationDraft(stationKey, value)
    }
    const subscribeDraft = (listener: (value: string) => void): (() => void) => {
      if (stationKey === undefined) {
        return deps.store.subscribe(snapshot => listener(snapshot.draft))
      }
      return subscribeStationDraft((station, value) => {
        if (station === stationKey) listener(value)
      })
    }
    const component = createInlineChat({
      React: deps.React,
      t: deps.t,
      chat,
      questions: createQuestionsClient({ fetchImpl: upstream }),
      ...(stationKey === undefined ? {} : { stationKey }),
      ...(deps.workspace === undefined ? {} : { workspace: deps.workspace }),
      files: createFilesClient({ fetchImpl: upstream }),
      skills: conversationId => fetchSkills(upstream, conversationId, skillStation),
      readDraft,
      onDraft: writeDraft,
      subscribeDraft,
      ...(deps.onProject === undefined ? {} : { onProject: deps.onProject }),
    })
    cache.current = component
    componentKeys.set(component as object, key)
  }
  return cache.current
}
