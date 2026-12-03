/**
 * 设置域里的「设计工作台」页签（P6 F4）。
 *
 * 只有四组：保存位置 / 设计默认 / 导出 / 网页交付；宿主已有的模型、主题、
 * 终端、权限一概不在这里出现（SPEC 红线）。
 *
 * 目录选择按宿主 `folder/pick` 不可用时的降级走：直接给一个可编辑的路径框，
 * 用户粘贴绝对路径即可；不伪造一个假的选择器。
 */

import type { ClientContext, FetchLike, ReactApi, Translate } from '../types.js'
import { ASPECTS, DENSITIES, EXPORT_FORMATS, PAGE_STYLES, WEB_DELIVERIES, type PluginSettings } from '../../shared/settings.js'

/** 页签 id；与设置域里其它插件页签并列。 */
export const SETTINGS_TAB_ID = 'des-design'

const API = '/des-design/api/settings'

/** 页签依赖。 */
export interface SettingsTabDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
}

/** 设置页组件用到的 props（宿主只给这四个，多取没有意义）。 */
interface TabProps {
  visible?: boolean
}

/** 取 JSON 信封里的 data；失败抛带码的错，由组件显示成一行灰字。 */
async function request(fetchImpl: FetchLike, init?: { method: string; body: unknown }): Promise<PluginSettings> {
  const response = await fetchImpl(API, {
    method: init?.method ?? 'GET',
    headers: init === undefined ? {} : { 'content-type': 'application/json' },
    ...(init === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
  const envelope = (await response.json()) as { ok?: boolean; data?: PluginSettings; error?: { message?: string } }
  if (envelope.ok !== true || envelope.data === undefined) {
    throw new Error(envelope.error?.message ?? `settings ${String(response.status)}`)
  }
  return envelope.data
}

/** 构建页签组件。 */
export function createSettingsTab(deps: SettingsTabDeps): (props: TabProps) => unknown {
  const React = deps.React
  return function SettingsTab(props: TabProps): unknown {
    const [settings, setSettings] = React.useState<PluginSettings | null>(null)
    const [note, setNote] = React.useState('settings.state.loading')

    React.useEffect(() => {
      let alive = true
      request(deps.fetchImpl)
        .then(value => {
          if (!alive) return
          setSettings(value)
          setNote('')
        })
        .catch(() => {
          if (alive) setNote('settings.state.failed')
        })
      return () => {
        alive = false
      }
    }, [])

    if (props.visible === false) return null
    if (settings === null) {
      return React.createElement('div', { className: 'dsd-settings-tab' },
        React.createElement('p', { className: 'dsd-settings-note' }, deps.t(note)),
      )
    }

    const update = (mutate: (draft: PluginSettings) => void): void => {
      const draft: PluginSettings = {
        saveRoot: settings.saveRoot,
        design: { ...settings.design },
        exporting: { ...settings.exporting },
        webDelivery: settings.webDelivery,
      }
      mutate(draft)
      setSettings(draft)
    }
    const save = (): void => {
      setNote('settings.state.saving')
      request(deps.fetchImpl, { method: 'PATCH', body: settings })
        .then(() => setNote('settings.state.saved'))
        .catch(() => setNote('settings.state.failed'))
    }

    const select = (label: string, value: string, options: readonly string[], onChange: (next: string) => void): unknown =>
      React.createElement('label', { className: 'dsd-settings-row' },
        React.createElement('span', { className: 'dsd-settings-label' }, deps.t(label)),
        React.createElement('select', {
          className: 'dsd-settings-select',
          value,
          onChange: (event: { target?: { value?: string } }) => onChange(event.target?.value ?? value),
        }, ...options.map(option => React.createElement('option', { key: option, value: option }, option))),
      )

    const field = (label: string, value: string, onChange: (next: string) => void, hint?: string): unknown =>
      React.createElement('label', { className: 'dsd-settings-row' },
        React.createElement('span', { className: 'dsd-settings-label' }, deps.t(label)),
        React.createElement('input', {
          className: 'dsd-settings-input',
          type: 'text',
          value,
          placeholder: deps.t('settings.save.rootPlaceholder'),
          onChange: (event: { target?: { value?: string } }) => onChange(event.target?.value ?? value),
        }),
        ...(hint === undefined ? [] : [React.createElement('span', { className: 'dsd-settings-hint' }, deps.t(hint))]),
      )

    return React.createElement('div', { className: 'dsd-settings-tab' },
      React.createElement('h3', { className: 'dsd-settings-title' }, deps.t('settings.title')),

      React.createElement('section', { className: 'dsd-settings-group' },
        React.createElement('h4', {}, deps.t('settings.group.save')),
        field('settings.save.root', settings.saveRoot, next => update(draft => { draft.saveRoot = next.trim() }), 'settings.save.hint'),
      ),

      React.createElement('section', { className: 'dsd-settings-group' },
        React.createElement('h4', {}, deps.t('settings.group.design')),
        select('settings.design.style', settings.design.pageStyle, PAGE_STYLES, next => update(draft => { draft.design.pageStyle = next as PluginSettings['design']['pageStyle'] })),
        field('settings.design.theme', settings.design.pptTheme, next => update(draft => { draft.design.pptTheme = next.trim() === '' ? 'default' : next.trim() })),
        select('settings.design.aspect', settings.design.aspect, ASPECTS, next => update(draft => { draft.design.aspect = next as PluginSettings['design']['aspect'] })),
        select('settings.design.density', settings.design.density, DENSITIES, next => update(draft => { draft.design.density = next as PluginSettings['design']['density'] })),
      ),

      React.createElement('section', { className: 'dsd-settings-group' },
        React.createElement('h4', {}, deps.t('settings.group.export')),
        select('settings.export.format', settings.exporting.format, EXPORT_FORMATS, next => update(draft => { draft.exporting.format = next as PluginSettings['exporting']['format'] })),
        field('settings.export.dir', settings.exporting.outputDir, next => update(draft => { draft.exporting.outputDir = next.trim() })),
        React.createElement('p', { className: 'dsd-settings-hint' }, deps.t('settings.export.concurrency')),
      ),

      React.createElement('section', { className: 'dsd-settings-group' },
        React.createElement('h4', {}, deps.t('settings.group.web')),
        select('settings.web.delivery', settings.webDelivery, WEB_DELIVERIES, next => update(draft => { draft.webDelivery = next as PluginSettings['webDelivery'] })),
      ),

      React.createElement('div', { className: 'dsd-settings-actions' },
        React.createElement('button', { type: 'button', className: 'dsd-btn', onClick: save }, deps.t('settings.save.button')),
        React.createElement('span', { className: 'dsd-settings-note' }, note === '' ? '' : deps.t(note)),
      ),
    )
  }
}

/**
 * 注册设置页签；宿主没有设置域时返回空解绑，面板其它部分不受影响。
 *
 * @param ctx - 客户端上下文。
 * @param deps - React / 翻译 / fetch。
 * @returns 解绑函数。
 */
export function registerSettingsTab(ctx: ClientContext, deps: SettingsTabDeps): () => void {
  const Tab = createSettingsTab(deps)
  return ctx.slots.inject('settings.plugins.tab', () =>
    ctx.slots.register({ name: 'settings.plugins.tab', id: SETTINGS_TAB_ID, order: 20, label: () => deps.t('settings.tab.label') }, Tab),
  )
}
