/**
 * 设置域里的「设计工作台」页签（P6 F4）。
 *
 * 只有四组：保存位置 / 设计默认 / 导出 / 网页交付；宿主已有的模型、主题、
 * 终端、权限一概不在这里出现（SPEC 红线）。
 *
 * 目录选择按宿主 `folder/pick` 不可用时的降级走：直接给一个可编辑的路径框，
 * 用户粘贴绝对路径即可；不伪造一个假的选择器。
 *
 * 结构：`useSettings` 管读与写，`renderGroups` 只排版四组字段。
 */

import type { ClientContext, FetchLike, ReactApi, Translate } from '../types.js'
import { ASPECTS, cloneSettings, DENSITIES, EXPORT_FORMATS, PAGE_STYLES, WEB_DELIVERIES, type PluginSettings } from '../../shared/settings.js'
import { apiPath } from '../../shared/api-paths.js'

/** 页签 id；与设置域里其它插件页签并列。 */
const SETTINGS_TAB_ID = 'des-design'

const API = apiPath('/settings')

/** 页签依赖。 */
export interface SettingsTabDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
}

/** 设置页组件用到的 props（宿主只给这一个，多取没有意义）。 */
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


function selectRow(deps: SettingsTabDeps, label: string, value: string, options: readonly string[], onChange: (next: string) => void): unknown {
  const React = deps.React
  return React.createElement('label', { className: 'dsd-settings-row' },
    React.createElement('span', { className: 'dsd-settings-label' }, deps.t(label)),
    React.createElement('select', {
      className: 'dsd-settings-select',
      value,
      onChange: (event: { target?: { value?: string } }) => onChange(event.target?.value ?? value),
    }, ...options.map(option => React.createElement('option', { key: option, value: option }, option))),
  )
}

function fieldRow(deps: SettingsTabDeps, label: string, value: string, onChange: (next: string) => void, hint?: string): unknown {
  const React = deps.React
  const hintNode = hint === undefined ? [] : [React.createElement('span', { className: 'dsd-settings-hint' }, deps.t(hint))]
  return React.createElement('label', { className: 'dsd-settings-row' },
    React.createElement('span', { className: 'dsd-settings-label' }, deps.t(label)),
    React.createElement('input', {
      className: 'dsd-settings-input',
      type: 'text',
      value,
      placeholder: deps.t('settings.save.rootPlaceholder'),
      onChange: (event: { target?: { value?: string } }) => onChange(event.target?.value ?? value),
    }),
    ...hintNode,
  )
}

function group(deps: SettingsTabDeps, title: string, children: unknown[]): unknown {
  return deps.React.createElement('section', { className: 'dsd-settings-group' },
    deps.React.createElement('h4', {}, deps.t(title)),
    ...children,
  )
}

/** 四组字段；每组的 onChange 只把新值写进草稿，不做额外判断。 */
function renderGroups(deps: SettingsTabDeps, settings: PluginSettings, update: (mutate: (draft: PluginSettings) => void) => void): unknown[] {
  const themeOf = (next: string): string => (next.trim() === '' ? 'default' : next.trim())
  return [
    group(deps, 'settings.group.save', [
      fieldRow(deps, 'settings.save.root', settings.saveRoot, next => update(draft => { draft.saveRoot = next.trim() }), 'settings.save.hint'),
    ]),
    group(deps, 'settings.group.design', [
      selectRow(deps, 'settings.design.style', settings.design.pageStyle, PAGE_STYLES, next => update(draft => { draft.design.pageStyle = next as PluginSettings['design']['pageStyle'] })),
      fieldRow(deps, 'settings.design.theme', settings.design.pptTheme, next => update(draft => { draft.design.pptTheme = themeOf(next) })),
      selectRow(deps, 'settings.design.aspect', settings.design.aspect, ASPECTS, next => update(draft => { draft.design.aspect = next as PluginSettings['design']['aspect'] })),
      selectRow(deps, 'settings.design.density', settings.design.density, DENSITIES, next => update(draft => { draft.design.density = next as PluginSettings['design']['density'] })),
    ]),
    group(deps, 'settings.group.export', [
      selectRow(deps, 'settings.export.format', settings.exporting.format, EXPORT_FORMATS, next => update(draft => { draft.exporting.format = next as PluginSettings['exporting']['format'] })),
      fieldRow(deps, 'settings.export.dir', settings.exporting.outputDir, next => update(draft => { draft.exporting.outputDir = next.trim() })),
      deps.React.createElement('p', { className: 'dsd-settings-hint' }, deps.t('settings.export.concurrency')),
    ]),
    group(deps, 'settings.group.web', [
      selectRow(deps, 'settings.web.delivery', settings.webDelivery, WEB_DELIVERIES, next => update(draft => { draft.webDelivery = next as PluginSettings['webDelivery'] })),
    ]),
  ]
}

/** 读设置并维护"保存中/已保存/失败"这一行提示。 */
function useSettings(deps: SettingsTabDeps) {
  const React = deps.React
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

  const update = (mutate: (draft: PluginSettings) => void): void => {
    if (settings === null) return
    const draft = cloneSettings(settings)
    mutate(draft)
    setSettings(draft)
  }

  const save = (): void => {
    if (settings === null) return
    setNote('settings.state.saving')
    request(deps.fetchImpl, { method: 'PATCH', body: settings })
      .then(() => setNote('settings.state.saved'))
      .catch(() => setNote('settings.state.failed'))
  }

  return { settings, note, update, save }
}

/** 构建页签组件。 */
function createSettingsTab(deps: SettingsTabDeps): (props: TabProps) => unknown {
  return function SettingsTab(props: TabProps): unknown {
    const React = deps.React
    const state = useSettings(deps)
    if (props.visible === false) return null
    if (state.settings === null) {
      return React.createElement('div', { className: 'dsd-settings-tab' },
        React.createElement('p', { className: 'dsd-settings-note' }, deps.t(state.note)),
      )
    }
    return React.createElement('div', { className: 'dsd-settings-tab' },
      React.createElement('h3', { className: 'dsd-settings-title' }, deps.t('settings.title')),
      ...renderGroups(deps, state.settings, state.update),
      React.createElement('div', { className: 'dsd-settings-actions' },
        React.createElement('button', { type: 'button', className: 'dsd-btn', onClick: state.save }, deps.t('settings.save.button')),
        React.createElement('span', { className: 'dsd-settings-note' }, state.note === '' ? '' : deps.t(state.note)),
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
