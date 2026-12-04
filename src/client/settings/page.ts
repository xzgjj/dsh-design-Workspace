/**
 * 设置弹窗（P13-3）：照 dsh-media-desk 的交互——遮罩 + 居中弹窗 + 顶部横排页签。
 *
 * 退出路径必须四条都可用：右上角 `×`、`Escape`、点击遮罩空白处、底部「完成」；
 * 关闭后焦点回到打开前的元素（通常是齿轮按钮），不留焦点在已卸载的页面里。
 *
 * 页签从左到右：设置 / 默认偏好·外观 / 版本 / 状态检测 / 模型设置。
 * 控件与数据钩子分别在 `settings-widgets.ts` 与 `settings-hooks.ts`，
 * 本文件只做页签装配与弹窗骨架，避免一个组件同时管请求、状态和排版。
 */

import { DENSITY_LABELS, type DesignPrefs } from '../design-prefs.js'
import type { PanelStore, PanelSnapshot } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { prefersReduced } from '../motion.js'
import { bindFetch } from '../fetch.js'
import type { SkillView } from '../../shared/skill.js'
import type { PluginSettings } from '../../shared/settings.js'
import type { BridgeView } from '../../shared/bridge.js'
import { createImagePanel } from './image-panel.js'
import { createBridgePanel } from './bridge-panel.js'
import { fieldOf, modelText, optionSelect, pathField, pick, renderBridgeCard, renderNav, row, section, skillRows, toolRows, TABS, type AgentInfoView, type ModelsView, type SettingsTab } from './settings-widgets.js'
import { useBridgeView, useDesignPrefs, useDialogLifecycle, useModelsView, usePluginSettings, useSettingsProbe } from './settings-hooks.js'

export type { SettingsTab } from './settings-widgets.js'

function renderGeneral(
  React: ReactApi,
  t: Translate,
  snapshot: PanelSnapshot,
  settings: PluginSettings | null,
  saveServer: (value: Partial<PluginSettings>) => void,
  note: string,
  pickFolder: (initial: string) => Promise<string | null>,
): unknown[] {
  const queue = snapshot.status?.queue
  const saveRoot = settings?.saveRoot ?? ''
  const outputDir = settings?.exporting.outputDir ?? ''
  const disabled = settings === null
  return [
    section(React, t('set2.project.title'), [
      fieldOf(React, t('set2.project.root'), pathField(React, t, {
        value: saveRoot,
        placeholder: t('set2.project.root.placeholder'),
        disabled,
        onCommit: (value: string) => saveServer({ saveRoot: value }),
        pick: pickFolder,
      }), 'saveRoot'),
      row(React, t('set2.project.current'), saveRoot === '' ? t('set2.project.default') : saveRoot),
      React.createElement('p', { className: 'dsd-set2-note' }, t('set2.project.note')),
    ]),
    section(React, t('set2.export.title'), [
      fieldOf(React, t('set2.export.dir'), pathField(React, t, {
        value: outputDir,
        placeholder: t('set2.export.dir.placeholder'),
        disabled,
        onCommit: (value: string) => saveServer({ exporting: { ...(settings?.exporting ?? { format: 'html', outputDir: '' }), outputDir: value } }),
        pick: pickFolder,
      }), 'outputDir'),
      React.createElement('p', { className: 'dsd-set2-note' }, t('set2.export.dir.note')),
      row(React, t('set2.export.format'), t('set2.export.format.auto')),
      row(React, t('set2.export.queue'), `${queue?.running ?? 0} / ${queue?.queued ?? 0}`),
      row(React, t('set2.settings.state'), t(note), note === 'set2.settings.failed' ? 'warn' : note === 'set2.settings.saved' ? 'ok' : 'normal'),
    ]),
  ]
}

function renderDesign(React: ReactApi, t: Translate, prefs: DesignPrefs, saved: boolean, skills: SkillView[], patch: (value: Partial<DesignPrefs>) => void): unknown[] {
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

function renderStatus(React: ReactApi, t: Translate, info: AgentInfoView | null, snapshot: PanelSnapshot, bridge: BridgeView | null, openBridge: () => void): unknown[] {
  const tools = info?.tools ?? []
  return [
    renderBridgeCard(React, t, bridge, openBridge),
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

/** 按页签装配内容；未识别的值回落「设置」。 */
function tabBody(input: {
  React: ReactApi
  t: Translate
  tab: SettingsTab
  snapshot: PanelSnapshot
  info: AgentInfoView | null
  skills: SkillView[]
  prefs: DesignPrefs
  saved: boolean
  models: ModelsView | null
  patch: (value: Partial<DesignPrefs>) => void
  ImagePanel: unknown
  bridge: BridgeView | null
  openBridge: () => void
  settings: PluginSettings | null
  saveServer: (value: Partial<PluginSettings>) => void
  note: string
  pickFolder: (initial: string) => Promise<string | null>
}): unknown[] {
  const { React, t, tab, snapshot } = input
  if (tab === 'design') return renderDesign(React, t, input.prefs, input.saved, input.skills, input.patch)
  if (tab === 'version') return renderVersion(React, t, snapshot)
  if (tab === 'status') return renderStatus(React, t, input.info, snapshot, input.bridge, input.openBridge)
  if (tab === 'model') return renderModel(React, t, input.prefs, input.models, input.patch, input.ImagePanel)
  return renderGeneral(React, t, snapshot, input.settings, input.saveServer, input.note, input.pickFolder)
}

/**
 * 创建设置页组件。
 *
 * @param deps - React、翻译、状态仓与可注入 fetch。
 */
export function createSettingsPage(deps: { React: ReactApi; t: Translate; store: PanelStore; fetchImpl?: FetchLike; pickFolder?: (initial: string) => Promise<string | null> }) {
  // fetch 绑定与两个面板都只建一次：面板组件类型稳定，重渲染不会重挂、不丢草稿。
  const fetchImpl = bindFetch(deps.fetchImpl)
  const pickFolder = deps.pickFolder ?? (() => Promise.resolve(null))
  const ImagePanel = createImagePanel({ React: deps.React, t: deps.t, fetchImpl })
  const BridgePanel = createBridgePanel({ React: deps.React, t: deps.t, fetchImpl })
  return function SettingsPage(): unknown {
    const { React, t, store } = deps
    const snapshot = store.get()
    const [info, setInfo] = React.useState<AgentInfoView | null>(null)
    const [skills, setSkills] = React.useState<SkillView[]>([])
    const [bridgeOpen, setBridgeOpen] = React.useState(false)
    const dialogRef = React.useRef<HTMLElement | null>(null)
    // Esc 要分两级：二级页先退首页，再按一次才关弹窗；用 ref 读最新值，避免重挂监听。
    const bridgeOpenRef = React.useRef(false)
    bridgeOpenRef.current = bridgeOpen

    useSettingsProbe(React, fetchImpl, snapshot.settingsOpen, (next, nextSkills) => {
      if (next !== null) setInfo(next)
      if (nextSkills !== null) setSkills(nextSkills)
    })
    const models = useModelsView(React, fetchImpl, snapshot.settingsOpen)
    const bridge = useBridgeView(React, fetchImpl, snapshot.settingsOpen, bridgeOpen)
    const plugin = usePluginSettings(React, fetchImpl, snapshot.settingsOpen)
    const design = useDesignPrefs(React)
    const close = (): void => store.setSettings(false)
    useDialogLifecycle(React, close, bridgeOpenRef, setBridgeOpen, dialogRef)

    const el = React.createElement
    const tab = snapshot.settingsTab ?? 'general'
    const detail = bridgeOpen && tab === 'status'
    const pages = detail
      ? [el(BridgePanel, { key: 'bridge', onBack: () => setBridgeOpen(false) })]
      : tabBody({
          React, t, tab, snapshot, info, skills, prefs: design.prefs, saved: design.saved, models,
          patch: design.patch, ImagePanel, bridge, openBridge: () => setBridgeOpen(true),
          settings: plugin.settings, saveServer: plugin.save, note: plugin.note, pickFolder,
        })

    return el('div', {
      className: 'dsd-set2-mask',
      onPointerDown: (event: Record<string, unknown>) => {
        if (event.target === event.currentTarget) close()
      },
    },
      el('div', { className: 'dsd-set2', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dsd-set2-title', ref: dialogRef },
        el('header', { className: 'dsd-set2-head' },
          el('h2', { id: 'dsd-set2-title' }, t('top.settings')),
          el('span', { className: 'dsd-set2-model' }, modelText(t, snapshot)),
          el('button', { type: 'button', className: 'dsd-icon-btn dsd-set2-close', onClick: close, 'aria-label': t('settings.close') }, '×'),
        ),
        renderNav(React, t, tab, id => { setBridgeOpen(false); store.setSettingsTab(id) }),
        el('div', { className: 'dsd-set2-body', key: detail ? 'bridge' : tab, 'data-tab': detail ? 'bridge' : tab }, ...pages),
        el('footer', { className: 'dsd-set2-foot' },
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: close }, t('settings.done')),
        ),
      ),
    )
  }
}
