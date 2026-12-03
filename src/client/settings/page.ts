/**
 * 全屏设置页（S0.5）：点齿轮后整页替换为「设置 / 设计 / 模型助手」。
 *
 * 为什么不再用侧抽屉：抽屉只能看不能改，且把工位压在下面；
 * 全屏页给三栏各自的空间，也方便后续加"技能/样式/导出队列"这些长列表。
 *
 * 三个分栏从左到右：
 * 1. 设置：模型、引擎、外观、工作区、版本、清空对话；
 * 2. 设计：网页默认风格、PPT 默认主题、密度、动效偏好，以及两层 skill 的中文说明；
 * 3. 模型助手：preset id、恰好四类工具、当前模型、取消策略、无 MCP 的硬结论。
 */

import type { StatusView } from '../../shared/contract.js'
import { DENSITY_LABELS, readPrefs, writePrefs, type DesignPrefs } from '../design-prefs.js'
import { forgetThread, type ChatClient } from '../chat/controller.js'
import { initialChat } from '../chat/state.js'
import type { PanelStore, PanelSnapshot } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { prefersReduced } from '../motion.js'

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

interface SkillView {
  name: string
  layer: 'knowledge' | 'render'
  label: string
  purpose: string
  detected: boolean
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

/**
 * 创建设置页组件。
 *
 * @param deps - React、翻译、状态仓、对话客户端与可注入 fetch。
 */
export function createSettingsPage(deps: { React: ReactApi; t: Translate; store: PanelStore; chat: ChatClient; fetchImpl?: FetchLike }) {
  return function SettingsPage(): unknown {
    const { React, t, store } = deps
    const snapshot = store.get()
    const [info, setInfo] = React.useState<AgentInfoView | null>(null)
    const [skills, setSkills] = React.useState<SkillView[]>([])
    const [prefs, setPrefs] = React.useState<DesignPrefs>(readPrefs())
    const [saved, setSaved] = React.useState(true)
    const fetchImpl = deps.fetchImpl ?? (globalThis.fetch as unknown as FetchLike)

    React.useEffect(() => {
      if (!snapshot.settingsOpen) return undefined
      let alive = true
      void fetchImpl(`${API}/agent/info`, { cache: 'no-store' })
        .then(response => (response.ok ? response.json() : null))
        .then((raw: unknown) => {
          const body = raw as { ok?: boolean; data?: AgentInfoView } | null
          if (alive && body?.ok === true && body.data !== undefined) setInfo(body.data)
        })
        .catch(() => {
          // 读取失败就显示"未接通"，不假装有四类工具。
        })
      void fetchImpl(`${API}/engine/skills`, { cache: 'no-store' })
        .then(response => (response.ok ? response.json() : null))
        .then((raw: unknown) => {
          const body = raw as { ok?: boolean; data?: { web?: SkillView[] } } | null
          if (alive && body?.ok === true && body.data?.web !== undefined) setSkills(body.data.web)
        })
        .catch(() => {
          // 同上：探测失败按"未接线"展示。
        })
      return () => { alive = false }
    }, [snapshot.settingsOpen])

    const close = (): void => store.setSettings(false)
    const patchPrefs = (value: Partial<DesignPrefs>): void => {
      const next = { ...prefs, ...value }
      setPrefs(next)
      setSaved(writePrefs(next))
    }
    const tab = snapshot.settingsTab ?? 'general'
    const el = React.createElement

    const nav = el('nav', { className: 'dsd-set2-tabs', role: 'tablist' },
      ...TABS.map(item => el('button', {
        key: item.id,
        type: 'button',
        role: 'tab',
        className: 'dsd-set2-tab',
        'data-active': String(tab === item.id),
        'aria-selected': String(tab === item.id),
        onClick: () => store.setSettingsTab(item.id),
      }, t(item.labelKey))),
    )

    const general = [
      section(React, t('set2.general.model'), [
        row(React, t('settings.model.current'), modelText(deps.t, snapshot)),
        row(React, t('settings.model.engine'), snapshot.status?.engine.ok === true ? t('settings.on') : t('settings.off'), snapshot.status?.engine.ok === true ? 'ok' : 'warn'),
        row(React, t('set2.general.queue'), `${snapshot.status?.queue.running ?? 0} / ${snapshot.status?.queue.queued ?? 0}`),
      ]),
      section(React, t('settings.appearance.title'), [
        row(React, t('settings.appearance.theme'), t('settings.appearance.themeValue')),
        row(React, t('settings.appearance.motion'), prefersReduced() ? t('settings.appearance.reduced') : t('settings.appearance.full')),
      ]),
      section(React, t('settings.version.title'), [
        row(React, 'package', snapshot.status?.packageVersion ?? '—'),
        row(React, 'contract', String(snapshot.status?.contractVersion ?? '—')),
        row(React, 'adapter', String(snapshot.status?.adapterVersion ?? '—')),
      ]),
      el('button', {
        type: 'button',
        className: 'dsd-set2-action',
        onClick: () => {
          store.setChat(initialChat())
          forgetThread()
          close()
        },
      }, t('settings.chat.clear')),
    ]

    const design = [
      section(React, t('set2.design.defaults'), [
        el('label', { className: 'dsd-set2-field', key: 'pageStyle' },
          el('span', null, t('set2.design.pageStyle')),
          el('select', {
            className: 'dsd-new-input',
            value: prefs.pageStyle,
            onChange: (event: Record<string, unknown>) => patchPrefs({ pageStyle: String((event.target as { value?: string } | undefined)?.value ?? prefs.pageStyle) }),
          },
          el('option', { value: 'editorial' }, '编辑部 · 黑白纸感'),
          el('option', { value: 'swiss' }, '瑞士 · 网格克制'),
          el('option', { value: 'soft' }, '暖白 · 产品叙事'),
          ),
        ),
        el('label', { className: 'dsd-set2-field', key: 'pptTheme' },
          el('span', null, t('set2.design.pptTheme')),
          el('input', {
            className: 'dsd-new-input',
            value: prefs.pptTheme,
            onChange: (event: Record<string, unknown>) => patchPrefs({ pptTheme: String((event.target as { value?: string } | undefined)?.value ?? '') }),
          }),
        ),
        el('label', { className: 'dsd-set2-field', key: 'density' },
          el('span', null, t('set2.design.density')),
          el('select', {
            className: 'dsd-new-input',
            value: prefs.density,
            onChange: (event: Record<string, unknown>) => patchPrefs({ density: String((event.target as { value?: string } | undefined)?.value ?? 'balanced') as DesignPrefs['density'] }),
          },
          el('option', { value: 'airy' }, DENSITY_LABELS.airy),
          el('option', { value: 'balanced' }, DENSITY_LABELS.balanced),
          el('option', { value: 'compact' }, DENSITY_LABELS.compact),
          ),
        ),
        el('label', { className: 'dsd-set2-field', key: 'motion' },
          el('span', null, t('set2.design.motion')),
          el('select', {
            className: 'dsd-new-input',
            value: prefs.motion,
            onChange: (event: Record<string, unknown>) => patchPrefs({ motion: String((event.target as { value?: string } | undefined)?.value ?? 'full') as DesignPrefs['motion'] }),
          },
          el('option', { value: 'full' }, t('settings.appearance.full')),
          el('option', { value: 'reduced' }, t('settings.appearance.reduced')),
          ),
        ),
        row(React, t('set2.design.saved'), saved ? t('set2.design.saved.ok') : t('set2.design.saved.local'), saved ? 'ok' : 'warn'),
      ]),
      section(React, t('set2.design.skills'), skills.length === 0
        ? [el('p', { className: 'dsd-set2-note' }, t('set2.design.skills.empty'))]
        : skills.map(item => el('div', { className: 'dsd-set2-skill', key: item.name, 'data-on': String(item.detected) },
            el('span', { className: 'dsd-set2-skill-name' }, item.name),
            el('span', { className: 'dsd-set2-skill-label' }, `${item.label} · ${item.layer === 'knowledge' ? t('set2.design.knowledge') : t('set2.design.render')}`),
            el('span', { className: 'dsd-set2-skill-purpose' }, item.purpose),
            el('span', { className: 'dsd-set2-skill-state' }, item.detected ? t('set2.detected') : t('set2.missing')),
          ))),
    ]

    const agent = [
      section(React, t('set2.agent.preset'), [
        row(React, t('set2.agent.preset'), info?.preset ?? 'des-design'),
        row(React, t('set2.agent.model'), info?.model ?? modelText(deps.t, snapshot)),
        row(React, t('set2.agent.toolcount'), info === null ? '—' : String(info.tools?.length ?? 0), info?.tools?.length === 4 ? 'ok' : 'warn'),
        row(React, t('set2.agent.mcp'), t('set2.agent.mcp.none'), 'ok'),
      ]),
      section(React, t('set2.agent.tools'), info === null || (info.tools?.length ?? 0) === 0
        ? [el('p', { className: 'dsd-set2-note' }, t('set2.agent.tools.empty'))]
        : (info.tools ?? []).map(tool => el('div', { className: 'dsd-set2-tool', key: tool.id },
            el('span', { className: 'dsd-set2-tool-family' }, FAMILY_LABEL[tool.family] ?? tool.family),
            el('span', { className: 'dsd-set2-tool-pkg' }, tool.name),
          ))),
      section(React, t('set2.agent.cancel'), [
        row(React, t('set2.agent.cancel.rule'), t('set2.agent.cancel.value')),
        row(React, t('set2.agent.cancel.watchdog'), t('set2.agent.cancel.watchdog.value')),
      ]),
    ]

    const body = tab === 'general' ? general : tab === 'design' ? design : agent

    return el('div', { className: 'dsd-set2', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dsd-set2-title' },
      el('header', { className: 'dsd-set2-head' },
        el('button', { type: 'button', className: 'dsd-icon-btn', onClick: close, 'aria-label': t('settings.close') }, '←'),
        el('h2', { id: 'dsd-set2-title' }, t('top.settings')),
        el('span', { className: 'dsd-set2-model' }, modelText(deps.t, snapshot)),
      ),
      nav,
      el('div', { className: 'dsd-set2-body', 'data-tab': tab }, ...body),
    )
  }
}

function modelText(t: Translate, snapshot: PanelSnapshot): string {
  const model = snapshot.status?.model.current
  return model === null || model === undefined ? t('settings.model.none') : `${model.provider} · ${model.model}`
}
