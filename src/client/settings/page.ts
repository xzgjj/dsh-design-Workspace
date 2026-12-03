/**
 * 设置弹窗（P13-3）：照 dsh-media-desk 的交互——遮罩 + 居中弹窗 + 顶部横排页签。
 *
 * 退出路径必须四条都可用：右上角 `×`、`Escape`、点击遮罩空白处、底部「完成」；
 * 关闭后焦点回到打开前的元素（通常是齿轮按钮），不留焦点在已卸载的页面里。
 *
 * 页签从左到右：设置 / 默认偏好·外观 / 版本 / 状态检测 / 模型设置。
 * 页签条可横向滚动并按内容自适应，后续增删页签只需改 TABS 与一个渲染函数。
 *
 * 结构：数据加载在 `useSettingsProbe`，每个页签一个纯渲染函数，
 * SettingsPage 只负责装配——避免一个组件同时管请求、状态和排版。
 */

import { DENSITY_LABELS, readPrefs, writePrefs, type DesignPrefs } from '../design-prefs.js'
import type { PanelStore, PanelSnapshot } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { prefersReduced } from '../motion.js'
import { bindFetch } from '../fetch.js'
import type { SkillView } from '../../shared/skill.js'
import { createImagePanel } from './image-panel.js'

export type SettingsTab = 'general' | 'design' | 'version' | 'status' | 'model'

const TABS: Array<{ id: SettingsTab; labelKey: string }> = [
  { id: 'general', labelKey: 'set2.tab.general' },
  { id: 'design', labelKey: 'set2.tab.design' },
  { id: 'version', labelKey: 'set2.tab.version' },
  { id: 'status', labelKey: 'set2.tab.status' },
  { id: 'model', labelKey: 'set2.tab.model' },
]

interface AgentInfoView {
  available: boolean
  preset: string | null
  tools: Array<{ family: string; id: string; name: string }>
  model: string | null
}

interface ModelsView {
  current: { provider: string; model: string } | null
  providers: Array<{ id: string; name: string; models: Array<{ id: string; name: string }> }>
}

const API = '/des-design/api'

const FAMILY_LABEL: Record<string, string> = {
  file: '文件：读 / 改 / 写',
  goal: '目标：盯验收',
  plan: '计划：出步骤',
  skill: '技能：加载设计技能',
}

function row(React: ReactApi, label: string, value: string, tone?: string): unknown {
  return React.createElement('div', { className: 'dsd-set2-row', 'data-tone': tone ?? 'normal' },
    React.createElement('span', { className: 'dsd-set2-row-label' }, label),
    React.createElement('strong', { className: 'dsd-set2-row-value' }, value),
  )
}

function section(React: ReactApi, title: string, children: unknown[]): unknown {
  return React.createElement('section', { className: 'dsd-set2-section' },
    React.createElement('h3', null, title),
    React.createElement('div', { className: 'dsd-set2-rows' }, ...children),
  )
}

function modelText(t: Translate, snapshot: PanelSnapshot): string {
  const model = snapshot.status?.model.current
  return model === null || model === undefined ? t('settings.model.none') : `${model.provider} · ${model.model}`
}

/** 只取 JSON 的 data；`ok !== true` 时给 null，由调用方按"未接通"渲染。 */
async function fetchData<T>(fetchImpl: FetchLike, path: string): Promise<T | null> {
  const response = await fetchImpl(`${API}${path}`, { cache: 'no-store' })
  if (!response.ok) return null
  const body = (await response.json()) as { ok?: boolean; data?: T } | null
  return body?.ok === true && body.data !== undefined ? body.data : null
}

/** 取事件里的字符串；形状不确定时退回给定默认。 */
function pick(event: Record<string, unknown>, fallback: string): string {
  return String((event.target as { value?: string } | undefined)?.value ?? fallback)
}

function fieldOf(React: ReactApi, label: string, control: unknown, key: string): unknown {
  return React.createElement('label', { className: 'dsd-set2-field', key }, React.createElement('span', null, label), control)
}

function optionSelect(React: ReactApi, value: string, onChange: (value: string) => void, options: Array<[string, string]>, key?: string): unknown {
  return React.createElement('select', {
    className: 'dsd-new-input',
    key,
    value,
    onChange: (event: Record<string, unknown>) => onChange(pick(event, value)),
  }, ...options.map(([id, label]) => React.createElement('option', { key: id, value: id }, label)))
}

function skillRows(React: ReactApi, t: Translate, skills: SkillView[]): unknown[] {
  if (skills.length === 0) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.design.skills.empty'))]
  return skills.map(item => React.createElement('div', { className: 'dsd-set2-skill', key: item.name, 'data-on': String(item.detected) },
    React.createElement('span', { className: 'dsd-set2-skill-name' }, item.name),
    React.createElement('span', { className: 'dsd-set2-skill-label' }, `${item.label} · ${item.layer === 'knowledge' ? t('set2.design.knowledge') : t('set2.design.render')}`),
    React.createElement('span', { className: 'dsd-set2-skill-purpose' }, item.purpose),
    React.createElement('span', { className: 'dsd-set2-skill-state' }, item.detected ? t('set2.detected') : t('set2.missing')),
  ))
}

function toolRows(React: ReactApi, t: Translate, info: AgentInfoView | null): unknown[] {
  const tools = info?.tools ?? []
  if (tools.length === 0) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.agent.tools.empty'))]
  return tools.map(tool => React.createElement('div', { className: 'dsd-set2-tool', key: tool.id },
    React.createElement('span', { className: 'dsd-set2-tool-family' }, FAMILY_LABEL[tool.family] ?? tool.family),
    React.createElement('span', { className: 'dsd-set2-tool-pkg' }, tool.name),
  ))
}

/** 页签条：横排、可滚动；页签增减时按 TABS 自动伸缩。 */
function renderNav(React: ReactApi, t: Translate, tab: SettingsTab, store: PanelStore): unknown {
  return React.createElement('nav', { className: 'dsd-set2-tabs', role: 'tablist', 'aria-orientation': 'horizontal' },
    ...TABS.map(item => React.createElement('button', {
      key: item.id,
      type: 'button',
      role: 'tab',
      className: 'dsd-set2-tab',
      'data-active': String(tab === item.id),
      'aria-selected': String(tab === item.id),
      onClick: () => store.setSettingsTab(item.id),
    }, t(item.labelKey))),
  )
}

function renderGeneral(React: ReactApi, t: Translate, snapshot: PanelSnapshot): unknown[] {
  const queue = snapshot.status?.queue
  return [
    section(React, t('set2.general.model'), [
      row(React, t('settings.model.current'), modelText(t, snapshot)),
      row(React, t('set2.general.queue'), `${queue?.running ?? 0} / ${queue?.queued ?? 0}`),
    ]),
  ]
}

function renderDesign(React: ReactApi, t: Translate, prefs: DesignPrefs, saved: boolean, skills: SkillView[], patch: (value: Partial<DesignPrefs>) => void, pickFolder: (initial: string) => Promise<string | null>): unknown[] {
  return [
    section(React, t('settings.appearance.title'), [
      row(React, t('settings.appearance.theme'), t('settings.appearance.themeValue')),
      row(React, t('settings.appearance.motion'), prefersReduced() ? t('settings.appearance.reduced') : t('settings.appearance.full')),
    ]),
    section(React, t('set2.design.defaults'), [
      fieldOf(React, t('set2.design.pageStyle'), optionSelect(React, prefs.pageStyle, value => patch({ pageStyle: value }), [['editorial', '编辑部 · 黑白纸感'], ['swiss', '瑞士 · 网格克制'], ['soft', '暖白 · 产品叙事']]), 'pageStyle'),
      fieldOf(React, t('set2.design.pptTheme'), React.createElement('input', {
        className: 'dsd-new-input',
        value: prefs.pptTheme,
        onChange: (event: Record<string, unknown>) => patch({ pptTheme: pick(event, '') }),
      }), 'pptTheme'),
      fieldOf(React, t('set2.design.density'), optionSelect(React, prefs.density, value => patch({ density: value as DesignPrefs['density'] }), [['airy', DENSITY_LABELS.airy], ['balanced', DENSITY_LABELS.balanced], ['compact', DENSITY_LABELS.compact]]), 'density'),
      fieldOf(React, t('set2.design.motion'), optionSelect(React, prefs.motion, value => patch({ motion: value as DesignPrefs['motion'] }), [['full', t('settings.appearance.full')], ['reduced', t('settings.appearance.reduced')]]), 'motion'),
      row(React, t('set2.design.saved'), saved ? t('set2.design.saved.ok') : t('set2.design.saved.local'), saved ? 'ok' : 'warn'),
    ]),
    section(React, t('set2.export.title'), [
      fieldOf(React, t('set2.export.path'), React.createElement('div', { className: 'dsd-set2-path' },
        React.createElement('input', {
          className: 'dsd-new-input',
          value: prefs.exportDir,
          placeholder: t('export.dialog.placeholder'),
          onChange: (event: Record<string, unknown>) => patch({ exportDir: pick(event, '') }),
        }),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn',
          onClick: () => {
            void pickFolder(prefs.exportDir).then(next => { if (next !== null) patch({ exportDir: next }) })
          },
        }, t('set2.export.pick')),
      ), 'exportDir'),
      React.createElement('p', { className: 'dsd-set2-note' }, t('set2.export.note')),
    ]),
    section(React, t('set2.design.skills'), skillRows(React, t, skills)),
  ]
}

function renderVersion(React: ReactApi, t: Translate, snapshot: PanelSnapshot): unknown[] {
  return [
    section(React, t('settings.version.title'), [
      row(React, 'package', snapshot.status?.packageVersion ?? '—'),
      row(React, 'contract', String(snapshot.status?.contractVersion ?? '—')),
      row(React, 'adapter', String(snapshot.status?.adapterVersion ?? '—')),
    ]),
  ]
}

function renderStatus(React: ReactApi, t: Translate, info: AgentInfoView | null, snapshot: PanelSnapshot): unknown[] {
  const tools = info?.tools ?? []
  return [
    section(React, t('set2.status.agent'), [
      row(React, t('set2.agent.preset'), info?.preset ?? 'des-design'),
      row(React, t('set2.agent.model'), info?.model ?? modelText(t, snapshot)),
      row(React, t('set2.agent.toolcount'), info === null ? '—' : String(tools.length), tools.length === 4 ? 'ok' : 'warn'),
      row(React, t('set2.agent.cancel.rule'), t('set2.agent.cancel.value')),
      row(React, t('set2.agent.cancel.watchdog'), t('set2.agent.cancel.watchdog.value')),
    ]),
    section(React, t('set2.agent.tools'), toolRows(React, t, info)),
  ]
}

function renderModel(React: ReactApi, t: Translate, prefs: DesignPrefs, models: ModelsView | null, patch: (value: Partial<DesignPrefs>) => void, ImagePanel: unknown): unknown[] {
  const route = prefs.modelRoute ?? models?.current ?? null
  const providers = models?.providers ?? []
  const routeText = route === null ? t('settings.model.none') : `${route.provider} · ${route.model}`
  const pickers = providers.length === 0
    ? [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.model.empty'))]
    : providers.map(provider => React.createElement('div', { className: 'dsd-set2-model-group', key: provider.id },
        React.createElement('span', { className: 'dsd-set2-model-provider' }, provider.name),
        React.createElement('div', { className: 'dsd-set2-model-list' },
          ...provider.models.map(model => React.createElement('button', {
            key: `${provider.id}:${model.id}`,
            type: 'button',
            className: 'dsd-set2-model-pill',
            'data-active': String(route !== null && route.provider === provider.id && route.model === model.id),
            onClick: () => patch({ modelRoute: { provider: provider.id, model: model.id } }),
          }, model.name)),
        ),
      ))
  return [
    section(React, t('set2.model.assistant'), [
      React.createElement('p', { className: 'dsd-set2-note' }, t('set2.model.lede')),
      row(React, t('settings.model.current'), routeText),
      React.createElement('div', { className: 'dsd-set2-model-list' },
        React.createElement('button', {
          type: 'button',
          className: 'dsd-set2-model-pill',
          'data-active': String(prefs.modelRoute === null),
          onClick: () => patch({ modelRoute: null }),
        }, t('set2.model.followHost')),
      ),
      ...pickers,
    ]),
    section(React, t('set2.image.title'), [
      React.createElement('p', { className: 'dsd-set2-note' }, t('set2.image.lede')),
      React.createElement(ImagePanel, null),
    ]),
  ]
}

/** 打开设置页时并行探测 agent 信息与技能清单；失败静默，按"未接通"展示。 */
function useSettingsProbe(React: ReactApi, fetchImpl: FetchLike, open: boolean, apply: (info: AgentInfoView | null, skills: SkillView[] | null) => void): void {
  React.useEffect(() => {
    if (!open) return undefined
    let alive = true
    void fetchData<AgentInfoView>(fetchImpl, '/agent/info')
      .then(data => { if (alive) apply(data, null) })
      .catch(() => { /* 探测失败按"未接通"展示，不伪造能力清单 */ })
    void fetchData<{ web?: SkillView[] }>(fetchImpl, '/engine/skills')
      .then(data => { if (alive) apply(null, data?.web ?? null) })
      .catch(() => { /* 同上 */ })
    return () => { alive = false }
  }, [open])
}

/** 按页签装配内容；未识别的值回落「设置」。 */
function tabBody(React: ReactApi, t: Translate, tab: SettingsTab, snapshot: PanelSnapshot, info: AgentInfoView | null, skills: SkillView[], prefs: DesignPrefs, saved: boolean, models: ModelsView | null, patch: (value: Partial<DesignPrefs>) => void, ImagePanel: unknown, pickFolder: (initial: string) => Promise<string | null>): unknown[] {
  if (tab === 'design') return renderDesign(React, t, prefs, saved, skills, patch, pickFolder)
  if (tab === 'version') return renderVersion(React, t, snapshot)
  if (tab === 'status') return renderStatus(React, t, info, snapshot)
  if (tab === 'model') return renderModel(React, t, prefs, models, patch, ImagePanel)
  return renderGeneral(React, t, snapshot)
}

/**
 * 创建设置页组件。
 *
 * @param deps - React、翻译、状态仓与可注入 fetch。
 */
export function createSettingsPage(deps: { React: ReactApi; t: Translate; store: PanelStore; fetchImpl?: FetchLike; pickFolder?: (initial: string) => Promise<string | null> }) {
  // fetch 绑定与生图面板都只建一次：面板组件类型稳定，重渲染不会重挂、不丢草稿。
  const fetchImpl = bindFetch(deps.fetchImpl)
  const pickFolder = deps.pickFolder ?? (() => Promise.resolve(null))
  const ImagePanel = createImagePanel({ React: deps.React, t: deps.t, fetchImpl })
  return function SettingsPage(): unknown {
    const { React, t, store } = deps
    const snapshot = store.get()
    const [info, setInfo] = React.useState<AgentInfoView | null>(null)
    const [skills, setSkills] = React.useState<SkillView[]>([])
    const [prefs, setPrefs] = React.useState<DesignPrefs>(readPrefs())
    const [saved, setSaved] = React.useState(true)
    const [models, setModels] = React.useState<ModelsView | null>(null)
    const dialogRef = React.useRef<HTMLElement | null>(null)

    useSettingsProbe(React, fetchImpl, snapshot.settingsOpen, (next, nextSkills) => {
      if (next !== null) setInfo(next)
      if (nextSkills !== null) setSkills(nextSkills)
    })

    // 模型助手复用 rea 的模型目录；读不到就只显示当前选择，不伪造提供方。
    React.useEffect(() => {
      if (!snapshot.settingsOpen) return undefined
      let alive = true
      void fetchData<ModelsView>(fetchImpl, '/rea/models')
        .then(data => { if (alive && data !== null) setModels(data) })
        .catch(() => { /* 目录不可读时保持当前模型 */ })
      return () => { alive = false }
    }, [snapshot.settingsOpen])

    // 弹窗生命周期：Esc 关闭、打开时聚焦第一个控件、关闭后把焦点还给齿轮按钮。
    React.useEffect(() => {
      const previous = document.activeElement as HTMLElement | null
      const closeOnEsc = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        store.setSettings(false)
      }
      window.addEventListener('keydown', closeOnEsc, true)
      const dialog = dialogRef.current
      const first = dialog?.querySelector<HTMLElement>('button.dsd-set2-tab, input, textarea, select')
      first?.focus()
      return () => {
        window.removeEventListener('keydown', closeOnEsc, true)
        previous?.focus?.()
      }
    }, [])

    const patchPrefs = (value: Partial<DesignPrefs>): void => {
      const next = { ...prefs, ...value }
      setPrefs(next)
      setSaved(writePrefs(next))
    }
    const el = React.createElement
    const close = (): void => store.setSettings(false)
    const tab = snapshot.settingsTab ?? 'general'
    const body = tabBody(React, t, tab, snapshot, info, skills, prefs, saved, models, patchPrefs, ImagePanel, pickFolder)

    return el('div', {
      className: 'dsd-set2-mask',
      onPointerDown: (event: Record<string, unknown>) => {
        if (event.target === event.currentTarget) close()
      },
    },
      el('div', {
        className: 'dsd-set2',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'dsd-set2-title',
        ref: dialogRef,
      },
        el('header', { className: 'dsd-set2-head' },
          el('h2', { id: 'dsd-set2-title' }, t('top.settings')),
          el('span', { className: 'dsd-set2-model' }, modelText(t, snapshot)),
          el('button', { type: 'button', className: 'dsd-icon-btn dsd-set2-close', onClick: close, 'aria-label': t('settings.close') }, '×'),
        ),
        renderNav(React, t, tab, store),
        el('div', { className: 'dsd-set2-body', key: tab, 'data-tab': tab }, ...body),
        el('footer', { className: 'dsd-set2-foot' },
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: close }, t('settings.done')),
        ),
      ),
    )
  }
}
