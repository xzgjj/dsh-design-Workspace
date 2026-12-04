/**
 * 设置页的数据钩子：探测、模型目录、桥视图、插件设置、设计偏好与弹窗生命周期。
 *
 * 每个钩子只负责一件事，失败都降级成"未接通/本地"而不是抛错——
 * 设置页打不开的代价远大于少显示一栏。
 */

import { readPrefs, writePrefs, type DesignPrefs } from '../design-prefs.js'
import type { ReactApi } from '../types.js'
import type { FetchLike } from '../types.js'
import type { SkillView } from '../../shared/skill.js'
import type { PluginSettings } from '../../shared/settings.js'
import type { BridgeView } from '../../shared/bridge.js'
import { fetchData, patchData, type AgentInfoView, type ModelsView } from './settings-widgets.js'

/** 打开设置页时并行探测 agent 信息与技能清单；失败静默，按"未接通"展示。 */
export function useSettingsProbe(React: ReactApi, fetchImpl: FetchLike, open: boolean, apply: (info: AgentInfoView | null, skills: SkillView[] | null) => void): void {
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

/** 模型助手复用 rea 的模型目录；读不到就只显示当前选择，不伪造提供方。 */
export function useModelsView(React: ReactApi, fetchImpl: FetchLike, open: boolean): ModelsView | null {
  const [models, setModels] = React.useState<ModelsView | null>(null)
  React.useEffect(() => {
    if (!open) return undefined
    let alive = true
    void fetchData<ModelsView>(fetchImpl, '/rea/models')
      .then(data => { if (alive && data !== null) setModels(data) })
      .catch(() => { /* 目录不可读时保持当前模型 */ })
    return () => { alive = false }
  }, [open])
  return models
}

/** 设置首页的「接入」卡片读同一份视图；二级页关闭后回读一次，保证卡片不过期。 */
export function useBridgeView(React: ReactApi, fetchImpl: FetchLike, open: boolean, bridgeOpen: boolean): BridgeView | null {
  const [bridge, setBridge] = React.useState<BridgeView | null>(null)
  React.useEffect(() => {
    if (!open) return undefined
    let alive = true
    void fetchData<BridgeView>(fetchImpl, '/bridge')
      .then(data => { if (alive) setBridge(data) })
      .catch(() => { /* 桥不可读时卡片按"未开启"展示 */ })
    return () => { alive = false }
  }, [open, bridgeOpen])
  return bridge
}

export interface PluginSettingsState {
  settings: PluginSettings | null
  note: string
  save: (value: Partial<PluginSettings>) => void
}

/** 设置首页只读插件设置：项目保存根与导出默认目录；模型不在首页重复出现。 */
export function usePluginSettings(React: ReactApi, fetchImpl: FetchLike, open: boolean): PluginSettingsState {
  const [settings, setSettings] = React.useState<PluginSettings | null>(null)
  const [note, setNote] = React.useState<string>('set2.settings.loading')
  React.useEffect(() => {
    if (!open) return undefined
    let alive = true
    setNote('set2.settings.loading')
    void fetchData<PluginSettings>(fetchImpl, '/settings')
      .then(data => {
        if (!alive) return
        setSettings(data)
        setNote(data === null ? 'set2.settings.unavailable' : 'set2.settings.loaded')
      })
      .catch(() => { if (alive) setNote('set2.settings.unavailable') })
    return () => { alive = false }
  }, [open])

  const save = (value: Partial<PluginSettings>): void => {
    if (settings === null) {
      setNote('set2.settings.unavailable')
      return
    }
    setNote('set2.settings.saving')
    void patchData<PluginSettings>(fetchImpl, '/settings', value)
      .then(next => {
        if (next === null) {
          setNote('set2.settings.failed')
          return
        }
        setSettings(next)
        setNote('set2.settings.saved')
      })
      .catch(() => setNote('set2.settings.failed'))
  }
  return { settings, note, save }
}

export interface DesignPrefsState {
  prefs: DesignPrefs
  saved: boolean
  patch: (value: Partial<DesignPrefs>) => void
}

/** 设计偏好只落本机 localStorage（`saved=false` 表示只在本机生效）。 */
export function useDesignPrefs(React: ReactApi): DesignPrefsState {
  const [prefs, setPrefs] = React.useState<DesignPrefs>(readPrefs())
  const [saved, setSaved] = React.useState(true)
  const patch = (value: Partial<DesignPrefs>): void => {
    const next = { ...prefs, ...value }
    setPrefs(next)
    setSaved(writePrefs(next))
  }
  return { prefs, saved, patch }
}

/**
 * 弹窗生命周期：Esc 两级返回（二级页先退，再关弹窗）、打开时聚焦第一个控件、
 * 关闭后把焦点还给齿轮按钮。
 */
export function useDialogLifecycle(
  React: ReactApi,
  close: () => void,
  bridgeOpenRef: { current: boolean },
  setBridgeOpen: (open: boolean) => void,
  dialogRef: { current: HTMLElement | null },
): void {
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const closeOnEsc = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (bridgeOpenRef.current) setBridgeOpen(false)
      else close()
    }
    window.addEventListener('keydown', closeOnEsc, true)
    const dialog = dialogRef.current
    dialog?.querySelector<HTMLElement>('button.dsd-set2-tab, input, textarea, select')?.focus()
    return () => {
      window.removeEventListener('keydown', closeOnEsc, true)
      previous?.focus?.()
    }
  }, [])
}
