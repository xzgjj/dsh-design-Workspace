/**
 * des-design 的 Client 半：左栏入口 + 整页面板 + 启停心跳（N-06）。
 *
 * 入口契约与 `dsh-rea` 一致：`sidebar.panellist` 一行与同名 `main` 面板必须
 * 同 id；bundle 顶层只允许一次 `__ModuleLoader__.load()`，其余副作用全部在
 * factory 闭包与 `apply` 里（`AGENTS.md` 红线 1/5）。
 *
 * 心跳：1.5 s × 连续 2 次失败才卸载；启用方向连续 2 次成功才挂回。
 * 页面先加载、插件后启用仍需刷新一次，这是 boot graph 的硬边界，不伪装自动恢复。
 */

import { createHeartbeat } from './heartbeat.js'
import { createPptClient } from './ppt/client.js'
import { createStationClient } from './station/client.js'
import { EN, ZH } from './locale.js'
import { createPanel } from './shell.js'
import { CONVERSATION_CSS } from './conversation/view.js'
import { WEB_PREVIEW_CSS } from './web/style.js'
import { BROWSER_CSS } from './browser/style.js'
import { STATION_DOCK_CSS } from './station/dock-style.js'
import { registerWebPreview, openWebPreview } from './web/register.js'
import { createChatDispatch } from './web/dispatch-chat.js'
import { registerSettingsTab } from './settings/tab.js'
import { createPanelStore } from './store.js'
import { createChatClient } from './conversation/chat-client.js'
import { createSessionsClient } from './conversation/sessions.js'
import { bindFetch } from './fetch.js'
import { CSS } from './theme.js'
import { runDisposers } from '../shared/dispose.js'
import { API_PREFIX } from '../shared/api-paths.js'
import type { ClientContext, ClientLoader, ReactApi, FetchLike } from './types.js'

const NAMESPACE = 'des-design'
const PANEL_ID = 'des-design'
const API = API_PREFIX

declare global {
  interface Window {
    __ModuleLoader__?: ClientLoader
  }
}

function createSidebarIcon(React: ReactApi): unknown {
  return function SidebarIcon(props: { size?: number }): unknown {
    const size = props.size ?? 16
    return React.createElement(
      'svg',
      { viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': true },
      React.createElement('rect', {
        x: 6,
        y: 10,
        width: 52,
        height: 44,
        rx: 8,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 4,
      }),
      React.createElement('path', { d: 'M20 46 L44 22', stroke: 'currentColor', strokeWidth: 4, strokeLinecap: 'round' }),
      React.createElement('path', {
        d: 'M34 22 L42 22 L42 30',
        stroke: 'currentColor',
        strokeWidth: 4,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      }),
    )
  }
}

function installOnContext(ctx: ClientContext, React: ReactApi, options: { fetchImpl?: FetchLike; document?: Document }): void {
  // HMR 重挂时旧 fiber 的命名空间可能已释放，重复注册同名会抛错并让入口消失。
  const namespace = `${NAMESPACE}-${Math.random().toString(36).slice(2, 8)}`
  const localeDisposers = [ctx.locale.register(namespace, 'zh', ZH), ctx.locale.register(namespace, 'en', EN)]
  const t = ctx.locale.bind(namespace)

  const documentRef = options.document ?? globalThis.document
  const style = documentRef.createElement('style')
  style.dataset.dsdTheme = ''
  style.textContent = `${CSS}\n${CONVERSATION_CSS}\n${WEB_PREVIEW_CSS}\n${STATION_DOCK_CSS}\n${BROWSER_CSS}`
  documentRef.head.append(style)

  const effect: (callback: () => () => void) => () => void = ctx.effect ?? (callback => callback())
  effect(() => () => {
    style.remove()
    runDisposers(localeDisposers)
  })

  // fetch 必须在入口绑定：存进 deps 后再调用，接收者会变成 deps，浏览器判为非法调用。
  const fetchImpl = bindFetch(options.fetchImpl)
  const store = createPanelStore({ fetchImpl })
 // 对话与工位共用同一个会话客户端，避免两处各自新建会话。
 const chat = createChatClient({ fetchImpl })
 const sessions = createSessionsClient({ fetchImpl })
  const ppt = createPptClient({ fetchImpl })
  const station = createStationClient({ fetchImpl })
  const openPreview = (request: { projectId: string; page?: string; title?: string; url?: string; html?: string }): boolean => openWebPreview(ctx, request)
  const Panel = createPanel({ React, t, store, ppt, station, chat, sessions, fetchImpl, document: documentRef, openPreview })
  const SidebarIcon = createSidebarIcon(React)

  // 右侧栏页签：宿主没有 better-sidebar 时 registerWebPreview 返回空解绑，面板照常工作。
  // 发送端口由入口装配：web 域只拿 `chat` 的实现，不 import 对话模块。
  const disposePreview = registerWebPreview(ctx, { React, t, fetchImpl, dispatch: createChatDispatch(chat) })
  const disposeSettings = registerSettingsTab(ctx, { React, t, fetchImpl })
  effect(() => () => {
    disposePreview()
    disposeSettings()
  })

  let disposers: Array<() => void> = []
  const mount = (): void => {
    if (disposers.length > 0) return
    disposers = [
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, Panel)),
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 4, label: () => t('tab.label') }, SidebarIcon),
      ),
    ]
  }
  const unmount = (): void => {
    if (disposers.length === 0) return
    runDisposers(disposers)
    disposers = []
  }

  mount()
  effect(() => () => unmount())
  void store.loadStatus()
  void store.loadWorks()

  const heartbeat = createHeartbeat({
    probe: async () => {
      try {
        const response = await fetchImpl(`${API}/status`, { cache: 'no-store' })
        return response.ok
      } catch {
        return false
      }
    },
    onOnline: () => {
      store.setOnline(true)
      mount()
    },
    onOffline: () => {
      store.setOnline(false)
      unmount()
    },
  })
  heartbeat.start()
  effect(() => () => heartbeat.stop())
}

/**
 * 注册客户端插件。
 *
 * @param loader - 页面里的模块加载器。
 * @param options - 可注入的 fetch/document（测试用）。
 */
function install(loader: ClientLoader, options: { fetchImpl?: FetchLike; document?: Document } = {}): void {
  loader.load({
    id: NAMESPACE,
    factory(require) {
      const React = require('react') as ReactApi
      return {
        inject: ['slots', 'locale'],
        apply: (ctx: ClientContext) => installOnContext(ctx, React, options),
      }
    },
  })
}

if (typeof window !== 'undefined' && window.__ModuleLoader__ !== undefined) {
  install(window.__ModuleLoader__)
}
