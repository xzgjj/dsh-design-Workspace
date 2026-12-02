/**
 * des-design 的 Client 半（第一步：左栏入口 + 整页占位）。
 *
 * 与 `dsh-rea` 同一套入口契约：
 *   `sidebar.panellist` 一行选中同 id 的 `main` 面板；
 *   3 秒心跳跟随 Host 启停（停用 3 秒内消失，启用 3 秒内挂回）。
 *
 * 页面此时只做三件事：证明路由通、证明版本对、告诉用户下一步做什么。
 * 四个工位在这里是"未开放"占位，不假装能生成。
 */

import type { StatusView } from '../shared/contract.js'

const NAMESPACE = 'des-design'
const PANEL_ID = 'des-design'
const API = '/des-design/api'

const ZH_FLAT: Record<string, string> = {
  'tab.label': '设计工作台',
  'home.kicker': '设计工作台',
  'home.title': '一个入口，四个工位',
  'home.subtitle': '演示文稿、网页、图文卡片、文字。这一步先把入口、管理与状态打通。',
  'home.status.online': 'Host 已连接',
  'home.status.offline': 'Host 未连接',
  'home.status.contract': '契约 v{version}',
  'home.status.model': '模型 {model}',
  'home.status.noModel': '未配置模型',
  'home.step.title': '第一步已完成',
  'home.step.body': '左栏入口、整页面板、状态接口与启停心跳已接通。四个工位将在后续步骤逐个落地。',
  'home.station.ppt': '演示文稿',
  'home.station.pptNote': '43 项能力 · 16:9 灯箱',
  'home.station.page': '网页',
  'home.station.pageNote': '六步成站',
  'home.station.card': '图文卡片',
  'home.station.cardNote': '3:4 组图',
  'home.station.text': '文字工坊',
  'home.station.textNote': '去 AI 味 · 改写',
  'home.soon': '即将开放',
  'home.refresh': '刷新状态',
}

const EN_FLAT: Record<string, string> = {
  'tab.label': 'Design Studio',
  'home.kicker': 'Design Studio',
  'home.title': 'One entry, four stations',
  'home.subtitle': 'Slides, web pages, social cards, copy. This step wires the entry, management and status.',
  'home.status.online': 'Host connected',
  'home.status.offline': 'Host offline',
  'home.status.contract': 'Contract v{version}',
  'home.status.model': 'Model {model}',
  'home.status.noModel': 'No model configured',
  'home.step.title': 'Step one is done',
  'home.step.body': 'Sidebar entry, full-page panel, status route and enable/disable heartbeat are wired. The four stations land in later steps.',
  'home.station.ppt': 'Slides',
  'home.station.pptNote': '43 operations · 16:9 lightbox',
  'home.station.page': 'Web page',
  'home.station.pageNote': 'Six steps to a site',
  'home.station.card': 'Social card',
  'home.station.cardNote': '3:4 set',
  'home.station.text': 'Copy studio',
  'home.station.textNote': 'De-AI · rewrite',
  'home.soon': 'Coming soon',
  'home.refresh': 'Refresh status',
}

const CSS = `
.dsd-root { height: 100%; overflow: auto; background: #F6F6F8; color: #0B0B0C;
  font: 14px/1.6 Inter, -apple-system, "Segoe UI", "PingFang SC", sans-serif; }
.dsd-wrap { max-width: 1120px; margin: 0 auto; padding: 32px 32px 64px; }
.dsd-top { display: flex; align-items: center; gap: 12px; margin-bottom: 40px; }
.dsd-kicker { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #6B6B73; }
.dsd-pills { margin-left: auto; display: flex; gap: 8px; align-items: center; }
.dsd-pill { padding: 4px 10px; border: 1px solid #E6E6EA; border-radius: 999px;
  background: #FFF; font-size: 12px; color: #3A3A3F; white-space: nowrap; }
.dsd-pill[data-on="false"] { color: #B42318; border-color: #FECACA; background: #FEF3F2; }
.dsd-refresh { border: 1px solid #E6E6EA; background: #FFF; border-radius: 8px;
  padding: 4px 10px; font-size: 12px; cursor: pointer; color: #3A3A3F; }
.dsd-refresh:hover { border-color: #C9C9D1; }
.dsd-hero h1 { margin: 0 0 8px; font-size: 32px; line-height: 1.2; letter-spacing: -.01em; }
.dsd-hero p { margin: 0; max-width: 760px; color: #6B6B73; }
.dsd-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 32px 0 24px; }
.dsd-card { border: 1px solid #E6E6EA; border-radius: 12px; background: #FFF; padding: 18px;
  min-height: 132px; display: flex; flex-direction: column; gap: 6px; }
.dsd-card h3 { margin: 0; font-size: 16px; }
.dsd-card small { color: #6B6B73; font-size: 12px; }
.dsd-card span { margin-top: auto; align-self: flex-start; font-size: 12px; color: #8A8A92;
  border: 1px dashed #DCDCE2; border-radius: 999px; padding: 2px 8px; }
.dsd-note { border: 1px solid #E6E6EA; border-left: 3px solid #2F6BFF; border-radius: 12px;
  background: #FFF; padding: 16px 18px; }
.dsd-note strong { display: block; margin-bottom: 4px; }
.dsd-note p { margin: 0; color: #6B6B73; }
@media (max-width: 900px) { .dsd-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: no-preference) {
  .dsd-card { transition: border-color 150ms ease-out; }
  .dsd-card:hover { border-color: #C9C9D1; }
}
`

/** 宿主注入的 React 形状（只需要这四件事）。 */
interface ReactApi {
  createElement(type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): unknown
  useState<T>(initial: T): [T, (next: T | ((previous: T) => T)) => void]
  useEffect(effect: () => void | (() => void), deps: unknown[]): void
  Fragment: unknown
}

declare global {
  interface Window {
    __ModuleLoader__?: ClientLoader
  }
}

interface ClientLoader {
  load(spec: { id: string; factory(require: (name: string) => unknown): ClientModule }): void
}

interface ClientModule {
  inject?: string[]
  apply(ctx: ClientContext): void
}

interface SlotArgs {
  name: string
  key?: string
  id?: string
  order?: number
  label?: () => string
}

interface ClientContext {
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

type FetchLike = (input: string, init?: Record<string, unknown>) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
}>

interface StatusPayload {
  ok: boolean
  data?: StatusView
}

/**
 * 注册客户端插件。
 *
 * @param loader - 页面里的模块加载器。
 * @param options - 可注入的 fetch（测试用）。
 */
export function install(
  loader: ClientLoader,
  options: { fetchImpl?: FetchLike; document?: Document } = {},
): void {
  loader.load({
    id: NAMESPACE,
    factory(require) {
      const React = require('react') as ReactApi
      return {
        inject: ['slots', 'locale'],
        apply(ctx: ClientContext): void {
          // HMR 重挂时旧 fiber 的命名空间可能已释放，重复注册同名会抛错并让入口消失。
          const namespace = `${NAMESPACE}-${Math.random().toString(36).slice(2, 8)}`
          const localeDisposers = [
            ctx.locale.register(namespace, 'zh', ZH_FLAT),
            ctx.locale.register(namespace, 'en', EN_FLAT),
          ]
          const t = ctx.locale.bind(namespace)

          const documentRef = options.document ?? globalThis.document
          const style = documentRef.createElement('style')
          style.dataset.dsdTheme = ''
          style.textContent = CSS
          documentRef.head.append(style)

          const effect: (callback: () => () => void) => () => void =
            ctx.effect ?? (callback => callback())
          effect(() => () => {
            style.remove()
            for (const dispose of localeDisposers) {
              try {
                dispose()
              } catch {
                // 旧 fiber 已释放该命名空间，重复释放无害。
              }
            }
          })

          const fetchImpl: FetchLike = options.fetchImpl ?? (globalThis.fetch as unknown as FetchLike)
          const Workbench = createWorkbench(React, { fetchImpl, t })

          const SidebarIcon = (props: { size?: number }): unknown => {
            const size = props.size ?? 16
            return React.createElement(
              'svg',
              {
                viewBox: '0 0 64 64',
                width: size,
                height: size,
                'aria-hidden': true,
              },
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
              React.createElement('path', {
                d: 'M20 46 L44 22',
                stroke: 'currentColor',
                strokeWidth: 4,
                strokeLinecap: 'round',
              }),
              React.createElement('path', {
                d: 'M34 22 L42 22 L42 30',
                stroke: 'currentColor',
                strokeWidth: 4,
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              }),
            )
          }

          let disposers: Array<() => void> = []
          const mount = (): void => {
            if (disposers.length > 0) return
            disposers = [
              ctx.slots.inject('main', () =>
                ctx.slots.register({ name: 'main', key: PANEL_ID }, Workbench),
              ),
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: PANEL_ID,
                    order: 4,
                    label: () => t('tab.label'),
                  },
                  SidebarIcon,
                ),
              ),
            ]
          }
          const unmount = (): void => {
            if (disposers.length === 0) return
            for (const dispose of disposers) {
              try {
                dispose()
              } catch {
                // 槽已经随宿主重建消失，重复释放无害。
              }
            }
            disposers = []
          }

          mount()
          effect(() => () => unmount())

          const check = (): void => {
            fetchImpl(`${API}/status`)
              .then(response => (response.ok ? mount() : unmount()))
              .catch(() => unmount())
          }
          const timer = setInterval(check, 3000)
          ;(timer as unknown as { unref?: () => void }).unref?.()
          effect(() => () => clearInterval(timer))
        },
      }
    },
  })
}

/** 页面组件：状态 + 四个占位工位。 */
function createWorkbench(
  React: ReactApi,
  deps: {
    fetchImpl: FetchLike
    t: (key: string, params?: Record<string, string | number>) => string
  },
): unknown {
  const STATIONS: Array<{ key: string; note: string }> = [
    { key: 'ppt', note: 'home.station.pptNote' },
    { key: 'page', note: 'home.station.pageNote' },
    { key: 'card', note: 'home.station.cardNote' },
    { key: 'text', note: 'home.station.textNote' },
  ]

  return function Workbench(): unknown {
    const [status, setStatus] = React.useState<StatusView | null>(null)
    const [online, setOnline] = React.useState(false)
    const [tick, setTick] = React.useState(0)

    React.useEffect(() => {
      let cancelled = false
      deps.fetchImpl(`${API}/status`)
        .then(async response => {
          if (cancelled) return
          if (!response.ok) {
            setOnline(false)
            setStatus(null)
            return
          }
          const body = (await response.json()) as StatusPayload
          if (cancelled) return
          setOnline(body.ok === true)
          setStatus(body.ok ? (body.data ?? null) : null)
        })
        .catch(() => {
          if (cancelled) return
          setOnline(false)
          setStatus(null)
        })
      return () => {
        cancelled = true
      }
    }, [tick])

    const model = status?.model.current
    return React.createElement(
      'div',
      { className: 'dsd-root' },
      React.createElement(
        'div',
        { className: 'dsd-wrap' },
        React.createElement(
          'div',
          { className: 'dsd-top' },
          React.createElement('span', { className: 'dsd-kicker' }, deps.t('home.kicker')),
          React.createElement(
            'div',
            { className: 'dsd-pills' },
            React.createElement(
              'span',
              { className: 'dsd-pill', 'data-on': String(online) },
              online ? deps.t('home.status.online') : deps.t('home.status.offline'),
            ),
            React.createElement(
              'span',
              { className: 'dsd-pill' },
              deps.t('home.status.contract', { version: status?.contractVersion ?? '—' }),
            ),
            React.createElement(
              'span',
              { className: 'dsd-pill' },
              model
                ? deps.t('home.status.model', { model: `${model.provider}/${model.model}` })
                : deps.t('home.status.noModel'),
            ),
            React.createElement(
              'button',
              {
                className: 'dsd-refresh',
                type: 'button',
                onClick: () => setTick(value => value + 1),
              },
              deps.t('home.refresh'),
            ),
          ),
        ),
        React.createElement(
          'div',
          { className: 'dsd-hero' },
          React.createElement('h1', null, deps.t('home.title')),
          React.createElement('p', null, deps.t('home.subtitle')),
        ),
        React.createElement(
          'div',
          { className: 'dsd-grid' },
          ...STATIONS.map(station =>
            React.createElement(
              'div',
              { className: 'dsd-card', key: station.key },
              React.createElement('h3', null, deps.t(`home.station.${station.key}`)),
              React.createElement('small', null, deps.t(station.note)),
              React.createElement('span', null, deps.t('home.soon')),
            ),
          ),
        ),
        React.createElement(
          'div',
          { className: 'dsd-note' },
          React.createElement('strong', null, deps.t('home.step.title')),
          React.createElement('p', null, deps.t('home.step.body')),
        ),
      ),
    )
  }
}

if (typeof window !== 'undefined' && window.__ModuleLoader__ !== undefined) {
  install(window.__ModuleLoader__)
}
