/**
 * 设置弹窗（P13-3）：照 dsh-media-desk 的交互——遮罩 + 居中弹窗 + 三路退出。
 *
 * 退出路径必须三条都可用：右上角 `×`、`Escape`、点击遮罩空白处；
 * 关闭后焦点回到打开前的元素（通常是齿轮按钮），不留焦点在已卸载的页面里。
 *
 * 三个页签（左侧竖排）：
 * 1. 设置：模型、队列、外观、版本；
 * 2. 设计：网页默认风格、PPT 默认主题、密度、动效与技能清单；
 * 3. 模型助手：preset、四类工具、当前模型、取消策略，以及生图接入面板。
 *
 * 结构：数据加载在 `useSettingsProbe`，三个页签各有一个纯渲染函数，
 * SettingsPage 只负责装配——避免一个组件同时管请求、状态和排版。
 */

import { DENSITY_LABELS, readPrefs, writePrefs, type DesignPrefs } from '../design-prefs.js'
import type { PanelStore, PanelSnapshot } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { prefersReduced } from '../motion.js'
import { bindFetch } from '../fetch.js'
import type { SkillView } from '../../shared/skill.js'
import { createImagePanel } from './image-panel.js'

export type SettingsTab = 'general' | 'design' | 'agent'

const TABS: Array<{ id: SettingsTab; labelKey: string }> = [
  { id: 'general', labelKey: 'set2.tab.general' },
  { id: 'design', labelKey: 'set2.tab.design' },
  { id: 'agent', labelKey: 'set2.tab.agent' },
]

interface AgentInfoView {
  available: boolean
  preset: string | null
  tools: Array<{ family: string; id: string; name: string }>
  model: string | null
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

function renderNav(React: ReactApi, t: Translate, tab: SettingsTab, store: PanelStore): unknown {
  return React.createElement('nav', { className: 'dsd-set2-tabs', role: 'tablist', 'aria-orientation': 'vertical' },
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
  const versions = snapshot.status
  return [
    section(React, t('set2.general.model'), [
      row(React, t('settings.model.current'), modelText(t, snapshot)),
      row(React, t('set2.general.queue'), `${queue?.running ?? 0} / ${queue?.queued ?? 0}`),
    ]),
    section(React, t('settings.appearance.title'), [
      row(React, t('settings.appearance.theme'), t('settings.appearance.themeValue')),
      row(React, t('settings.appearance.motion'), prefersReduced() ? t('settings.appearance.reduced') : t('settings.appearance.full')),
    ]),
    section(React, t('settings.version.title'), [
      row(React, 'package', versions?.packageVersion ?? '—'),
      row(React, 'contract', String(versions?.contractVersion ?? '—')),
      row(React, 'adapter', String(versions?.adapterVersion ?? '—')),
    ]),
  ]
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

function renderDesign(React: ReactApi, t: Translate, prefs: DesignPrefs, saved: boolean, skills: SkillView[], patch: (value: Partial<DesignPrefs>) => void): unknown[] {
  const skillRows = skills.length === 0
    ? [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.design.skills.empty'))]
    : skills.map(item => React.createElement('div', { className: 'dsd-set2-skill', key: item.name, 'data-on': String(item.detected) },
        React.createElement('span', { className: 'dsd-set2-skill-name' }, item.name),
        React.createElement('span', { className: 'dsd-set2-skill-label' }, `${item.label} · ${item.layer === 'knowledge' ? t('set2.design.knowledge') : t('set2.design.render')}`),
        React.createElement('span', { className: 'dsd-set2-skill-purpose' }, item.purpose),
        React.createElement('span', { className: 'dsd-set2-skill-state' }, item.detected ? t('set2.detected') : t('set2.missing')),
      ))
  return [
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
    section(React, t('set2.design.skills'), skillRows),
  ]
}

function toolRows(React: ReactApi, t: Translate, info: AgentInfoView | null): unknown[] {
  if (info === null) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.agent.tools.empty'))]
  const tools = info.tools ?? []
  if (tools.length === 0) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.agent.tools.empty'))]
  return tools.map(tool => React.createElement('div', { className: 'dsd-set2-tool', key: tool.id },
    React.createElement('span', { className: 'dsd-set2-tool-family' }, FAMILY_LABEL[tool.family] ?? tool.family),
    React.createElement('span', { className: 'dsd-set2-tool-pkg' }, tool.name),
  ))
}

function renderAgent(React: ReactApi, t: Translate, info: AgentInfoView | null, snapshot: PanelSnapshot, ImagePanel: unknown): unknown[] {
  const count = info === null ? '—' : String(info.tools?.length ?? 0)
  const countTone = info !== null && info.tools?.length === 4 ? 'ok' : 'warn'
  return [
    section(React, t('set2.agent.preset'), [
      row(React, t('set2.agent.preset'), info?.preset ?? 'des-design'),
      row(React, t('set2.agent.model'), info?.model ?? modelText(t, snapshot)),
      row(React, t('set2.agent.toolcount'), count, countTone),
    ]),
    section(React, t('set2.agent.tools'), toolRows(React, t, info)),
    section(React, t('set2.agent.cancel'), [
      row(React, t('set2.agent.cancel.rule'), t('set2.agent.cancel.value')),
      row(React, t('set2.agent.cancel.watchdog'), t('set2.agent.cancel.watchdog.value')),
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

function tabOf(snapshot: PanelSnapshot): SettingsTab {
  return snapshot.settingsTab ?? 'general'
}

/**
 * 创建设置页组件。
 *
 * @param deps - React、翻译、状态仓与可注入 fetch。
 */
export function createSettingsPage(deps: { React: ReactApi; t: Translate; store: PanelStore; fetchImpl?: FetchLike }) {
  return function SettingsPage(): unknown {
    const { React, t, store } = deps
    const snapshot = store.get()
    const [info, setInfo] = React.useState<AgentInfoView | null>(null)
    const [skills, setSkills] = React.useState<SkillView[]>([])
    const [prefs, setPrefs] = React.useState<DesignPrefs>(readPrefs())
    const [saved, setSaved] = React.useState(true)
    const fetchImpl = bindFetch(deps.fetchImpl)
    const dialogRef = React.useRef<HTMLElement | null>(null)

    useSettingsProbe(React, fetchImpl, snapshot.settingsOpen, (next, nextSkills) => {
      if (next !== null) setInfo(next)
      if (nextSkills !== null) setSkills(nextSkills)
    })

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
      const first = dialog?.querySelector<HTMLElement>('input, textarea, select, button.dsd-set2-tab')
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
    const tab = tabOf(snapshot)
    const el = React.createElement
    const ImagePanel = createImagePanel({ React, t, fetchImpl })
    const body = tab === 'general'
      ? renderGeneral(React, t, snapshot)
      : tab === 'design'
        ? renderDesign(React, t, prefs, saved, skills, patchPrefs)
        : renderAgent(React, t, info, snapshot, ImagePanel)
    const close = (): void => store.setSettings(false)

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
        el('div', { className: 'dsd-set2-main' },
          renderNav(React, t, tab, store),
          el('div', { className: 'dsd-set2-body', 'data-tab': tab }, ...body),
        ),
      ),
    )
  }
}
