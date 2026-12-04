/**
 * 设置页的小部件与数据读取（纯渲染 / 纯请求，不持有页面状态）。
 *
 * 从 `page.ts` 拆出来只为让"页签装配"与"控件实现"各自可读：
 * 行、区块、目录输入、技能/工具列表、页签条与「接入」卡片都在这里。
 */

import type { FetchLike, ReactApi, Translate } from '../types.js'
import type { PanelSnapshot } from '../store.js'
import type { SkillView } from '../../shared/skill.js'
import type { BridgeView } from '../../shared/bridge.js'
import { BRIDGE_STATE_TONE } from './bridge-panel.js'
import { API_PREFIX } from '../../shared/api-paths.js'

export type SettingsTab = 'general' | 'design' | 'version' | 'status' | 'model'

export const TABS: Array<{ id: SettingsTab; labelKey: string }> = [
  { id: 'general', labelKey: 'set2.tab.general' },
  { id: 'design', labelKey: 'set2.tab.design' },
  { id: 'version', labelKey: 'set2.tab.version' },
  { id: 'status', labelKey: 'set2.tab.status' },
  { id: 'model', labelKey: 'set2.tab.model' },
]

export interface AgentInfoView {
  available: boolean
  preset: string | null
  tools: Array<{ family: string; id: string; name: string }>
  model: string | null
}

export interface ModelsView {
  current: { provider: string; model: string } | null
  providers: Array<{ id: string; name: string; models: Array<{ id: string; name: string }> }>
}

const API = API_PREFIX

const FAMILY_LABEL: Record<string, string> = {
  file: '文件：读 / 改 / 写',
  goal: '目标：盯验收',
  plan: '计划：出步骤',
  skill: '技能：加载设计技能',
}

export function row(React: ReactApi, label: string, value: string, tone?: string): unknown {
  return React.createElement('div', { className: 'dsd-set2-row', 'data-tone': tone ?? 'normal' },
    React.createElement('span', { className: 'dsd-set2-row-label' }, label),
    React.createElement('strong', { className: 'dsd-set2-row-value' }, value),
  )
}

export function section(React: ReactApi, title: string, children: unknown[]): unknown {
  return React.createElement('section', { className: 'dsd-set2-section' },
    React.createElement('h3', null, title),
    React.createElement('div', { className: 'dsd-set2-rows' }, ...children),
  )
}

export function modelText(t: Translate, snapshot: PanelSnapshot): string {
  const model = snapshot.status?.model.current
  return model === null || model === undefined ? t('settings.model.none') : `${model.provider} · ${model.model}`
}

/** 只取 JSON 的 data；`ok !== true` 时给 null，由调用方按"未接通"渲染。 */
export async function fetchData<T>(fetchImpl: FetchLike, path: string): Promise<T | null> {
  const response = await fetchImpl(`${API}${path}`, { cache: 'no-store' })
  if (!response.ok) return null
  const body = (await response.json()) as { ok?: boolean; data?: T } | null
  return body?.ok === true && body.data !== undefined ? body.data : null
}

/** 写插件设置；失败返回 null，界面保持上一次可用值并提示。 */
export async function patchData<T>(fetchImpl: FetchLike, path: string, value: unknown): Promise<T | null> {
  const response = await fetchImpl(`${API}${path}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(value),
  })
  if (!response.ok) return null
  const body = (await response.json()) as { ok?: boolean; data?: T } | null
  return body?.ok === true && body.data !== undefined ? body.data : null
}

/** 取事件里的字符串；形状不确定时退回给定默认。 */
export function pick(event: Record<string, unknown>, fallback: string): string {
  return String((event.target as { value?: string } | undefined)?.value ?? fallback)
}

export function fieldOf(React: ReactApi, label: string, control: unknown, key: string): unknown {
  return React.createElement('label', { className: 'dsd-set2-field', key }, React.createElement('span', null, label), control)
}

/**
 * 目录输入：非受控 + 失焦/回车提交，避免每敲一个字就发一次 PATCH；
 * 选择目录与「恢复默认」直接提交。服务端回读后由页面重挂，值不会漂移。
 */
export function pathField(
  React: ReactApi,
  t: Translate,
  options: { value: string; placeholder: string; disabled: boolean; onCommit: (value: string) => void; pick: (initial: string) => Promise<string | null> },
): unknown {
  const commit = (event: Record<string, unknown>): void => {
    const value = pick(event, options.value).trim()
    if (value !== options.value) options.onCommit(value)
  }
  return React.createElement('div', { className: 'dsd-set2-path' },
    React.createElement('input', {
      className: 'dsd-new-input',
      defaultValue: options.value,
      key: `path-${options.value}`,
      placeholder: options.placeholder,
      disabled: options.disabled,
      onBlur: commit,
      onKeyDown: (event: Record<string, unknown>) => {
        const key = event as { key?: string; preventDefault?: () => void }
        if (key.key !== 'Enter') return
        key.preventDefault?.()
        commit(event)
      },
    }),
    React.createElement('button', {
      type: 'button',
      className: 'dsd-btn',
      disabled: options.disabled,
      onClick: () => {
        void options.pick(options.value).then(next => {
          if (next !== null) options.onCommit(next)
        })
      },
    }, t('set2.path.pick')),
    React.createElement('button', {
      type: 'button',
      className: 'dsd-btn',
      disabled: options.disabled || options.value === '',
      onClick: () => options.onCommit(''),
    }, t('set2.path.reset')),
  )
}

export function optionSelect(React: ReactApi, value: string, onChange: (value: string) => void, options: Array<[string, string]>, key?: string): unknown {
  return React.createElement('select', {
    className: 'dsd-new-input',
    key,
    value,
    onChange: (event: Record<string, unknown>) => onChange(pick(event, value)),
  }, ...options.map(([id, label]) => React.createElement('option', { key: id, value: id }, label)))
}

export function skillRows(React: ReactApi, t: Translate, skills: SkillView[]): unknown[] {
  if (skills.length === 0) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.design.skills.empty'))]
  return skills.map(item => React.createElement('div', { className: 'dsd-set2-skill', key: item.name, 'data-on': String(item.detected) },
    React.createElement('span', { className: 'dsd-set2-skill-name' }, item.name),
    React.createElement('span', { className: 'dsd-set2-skill-label' }, `${item.label} · ${item.layer === 'knowledge' ? t('set2.design.knowledge') : t('set2.design.render')}`),
    React.createElement('span', { className: 'dsd-set2-skill-purpose' }, item.purpose),
    React.createElement('span', { className: 'dsd-set2-skill-state' }, item.detected ? t('set2.detected') : t('set2.missing')),
  ))
}

export function toolRows(React: ReactApi, t: Translate, info: AgentInfoView | null): unknown[] {
  const tools = info?.tools ?? []
  if (tools.length === 0) return [React.createElement('p', { className: 'dsd-set2-note' }, t('set2.agent.tools.empty'))]
  return tools.map(tool => React.createElement('div', { className: 'dsd-set2-tool', key: tool.id },
    React.createElement('span', { className: 'dsd-set2-tool-family' }, FAMILY_LABEL[tool.family] ?? tool.family),
    React.createElement('span', { className: 'dsd-set2-tool-pkg' }, tool.name),
  ))
}

/** 页签条：横排、可滚动；页签增减时按 TABS 自动伸缩。 */
export function renderNav(React: ReactApi, t: Translate, tab: SettingsTab, onPick: (id: SettingsTab) => void): unknown {
  return React.createElement('nav', { className: 'dsd-set2-tabs', role: 'tablist', 'aria-orientation': 'horizontal' },
    ...TABS.map(item => React.createElement('button', {
      key: item.id,
      type: 'button',
      role: 'tab',
      className: 'dsd-set2-tab',
      'data-active': String(tab === item.id),
      'aria-selected': String(tab === item.id),
      onClick: () => onPick(item.id),
    }, t(item.labelKey))),
  )
}

/** 「接入」卡片：放在「状态检测」页，四件事一眼可见——开没开、连没连、有几项、能不能进。 */
export function renderBridgeCard(React: ReactApi, t: Translate, bridge: BridgeView | null, open: () => void): unknown {
  const state = bridge?.state ?? 'off'
  const enabled = bridge?.enabled === true
  const live = bridge?.sessions.live ?? 0
  const effective = (bridge?.tools ?? []).filter(tool => tool.effective).length
  const subtitle = !enabled
    ? t('set2.bridge.card.off')
    : live > 0
      ? t('set2.bridge.card.live', { n: live })
      : t('set2.bridge.card.armed', { n: effective })
  return React.createElement('section', { className: 'dsd-set2-section dsd-bridge-card', 'data-state': state },
    React.createElement('div', { className: 'dsd-bridge-card-head' },
      React.createElement('span', { className: 'dsd-bridge-dot', 'data-tone': BRIDGE_STATE_TONE[state] ?? 'off' }),
      React.createElement('div', { className: 'dsd-bridge-card-text' },
        React.createElement('strong', null, t('set2.bridge.card.title')),
        React.createElement('span', null, subtitle),
      ),
      React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: open }, t('set2.bridge.card.configure')),
    ),
  )
}
