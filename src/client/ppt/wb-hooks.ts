/**
 * 融合工作台的状态 hooks：实时画面、双击改字、自定义风格、演练计时、数据草稿、op 事务。
 *
 * 从组件里拆出来的原因：一个组件同时挂五个 useEffect 会超过"函数 ≤80 行 / 圈复杂度 ≤12"，
 * 而每个 hook 只做一件事，规则与行为都更容易核对。
 */

import type { Slide, WorkbenchProject } from '../../shared/contract.js'
import type { SimScenario } from '../../shared/ppt-data.js'
import { matchPick, pickOp } from '../../shared/ppt-pick.js'
import type { ReactApi } from '../types.js'
import { describeError } from '../http.js'
import { runBusy } from '../task.js'
import type { PptClient } from './client.js'
import { fetchFrameHtml, toBlobUrl, themeVars } from './live-client.js'
import type { FetchLike } from '../types.js'
import { createThemeClient, DEFAULT_THEME, type ThemeDraft, type WorkspaceTheme, type ThemeClient } from './theme-client.js'
import type { WbTab } from './wb-shell.js'
import type { WbPickView } from './wb-content.js'

export interface WbLive {
  url: string
  error: string
  reload: () => void
}

/** 画面：按 revision 现场取 HTML，换版本就回收旧 blob。 */
export function useWbLive(React: ReactApi, fetchImpl: FetchLike, projectId: string, revision: number): WbLive {
  const [live, setLive] = React.useState<{ url: string; error: string }>({ url: '', error: '' })
  const [nonce, setNonce] = React.useState<number>(0)
  const urlRef = React.useRef<string>('')

  React.useEffect(() => {
    if (projectId === '') return undefined
    let alive = true
    fetchFrameHtml(fetchImpl, projectId).then(html => {
      if (!alive) return
      const url = toBlobUrl(html)
      if (urlRef.current !== '') URL.revokeObjectURL(urlRef.current)
      urlRef.current = url
      setLive({ url, error: '' })
    }).catch((error: unknown) => {
      if (alive) setLive({ url: '', error: error instanceof Error ? error.message : describeError(error) })
    })
    return () => { alive = false }
  }, [projectId, revision, nonce])

  React.useEffect(() => () => { if (urlRef.current !== '') URL.revokeObjectURL(urlRef.current) }, [])
  return { url: live.url, error: live.error, reload: () => setNonce(value => value + 1) }
}

/** 双击改字：收桥消息、存"改哪一段"、应用时交给调用方发 op。 */
export function useWbPick(React: ReactApi, project: WorkbenchProject | null, notify: (text: string) => void) {
  const [pick, setPick] = React.useState<WbPickView | null>(null)
  const [pickDraft, setPickDraft] = React.useState<string>('')
  React.useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      // 只认工作台自己的画面 iframe：同页其它 iframe（网页/卡片预览）不能伪造改字。
      const fromFrame = Array.from(document.querySelectorAll('iframe.dsd-wb-frame')).some(frame => (frame as HTMLIFrameElement).contentWindow === event.source)
      if (!fromFrame) return
      const data = event.data as { ns?: string; type?: string; text?: unknown; index?: unknown } | null
      if (data === null || data.ns !== 'dsd-ppt' || data.type !== 'pick' || typeof data.text !== 'string') return
      const slides = project?.deck.slides ?? []
      const slide = slides[Number(data.index) - 1]
      if (slide === undefined) return
      const found = matchPick(slide, data.text)
      setPick({ match: found, text: data.text, index: Number(data.index), draft: found?.value ?? data.text })
      setPickDraft(found?.value ?? data.text)
      if (found === null) notify('这段字不在可编辑字段里，请在右侧「本页字段」改')
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [project])
  return { pick, setPick, pickDraft, setPickDraft }
}

/** 演练：页码、计时、键盘；只在本页签接管。 */
export function useWbRehearse(React: ReactApi, total: number, tab: WbTab) {
  const [index, setIndex] = React.useState<number>(0)
  const [running, setRunning] = React.useState<boolean>(false)
  const [elapsed, setElapsed] = React.useState<number>(0)

  React.useEffect(() => {
    if (tab !== 'rehearse') return undefined
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target !== null && /INPUT|TEXTAREA/.test(target.tagName)) return
      if (event.key === 'ArrowRight') setIndex(value => Math.min(total - 1, value + 1))
      if (event.key === 'ArrowLeft') setIndex(value => Math.max(0, value - 1))
      if (event.key === ' ') { event.preventDefault(); setRunning(value => !value) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab, total])

  React.useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setElapsed(value => value + 1), 1000)
    return () => clearInterval(timer)
  }, [running])

  return {
    index: Math.max(0, Math.min(total - 1, index)), setIndex, running, elapsed,
    toggle: () => setRunning(value => !value), reset: () => { setRunning(false); setElapsed(0) },
  }
}

/** 数据页签的本地草稿：改格子只动草稿，点"写回"才进稿。 */
export function useWbData(React: ReactApi, deckSlides: Slide[]) {
  const [dataId, setDataId] = React.useState<string>('')
  const [draft, setDraft] = React.useState<{ id: string; values: number[] } | null>(null)
  const [scenarios, setScenarios] = React.useState<SimScenario[]>([{ name: '基准', deltaPct: 0 }, { name: '乐观', deltaPct: 20 }, { name: '保守', deltaPct: -10 }])
  React.useEffect(() => { setDraft(null) }, [dataId, deckSlides.length])
  return {
    dataId, setDataId, draft, setDraft, scenarios, setScenarios,
    setCell: (id: string, values: number[], index: number, value: string): void => {
      const next = [...values]
      next[index] = Number(value)
      setDraft({ id, values: next })
    },
    addScenario: () => setScenarios(items => [...items, { name: `情景 ${items.length + 1}`, deltaPct: 0 }]),
    editScenario: (index: number, patch: Partial<SimScenario>) => setScenarios(items => items.map((item, at) => (at === index ? { ...item, ...patch } : item))),
    removeScenario: (index: number) => setScenarios(items => items.filter((_, at) => at !== index)),
  }
}

/** 工作区自定义风格：列表、草稿、套到画面上的广播。 */
export function useWbThemes(React: ReactApi, fetchImpl: Parameters<typeof createThemeClient>[0]['fetchImpl'], projectId: string, notify: (text: string) => void) {
  const api: ThemeClient = createThemeClient({ fetchImpl })
  const [busy, setBusy] = React.useState<boolean>(false)
  const busyRun = (run: () => Promise<void>): void => { void runBusy(setBusy, error => notify(describeError(error)), run) }
  const [items, setItems] = React.useState<WorkspaceTheme[]>([])
  const [customId, setCustomId] = React.useState<string>('')
  const [draft, setDraft] = React.useState<ThemeDraft>(DEFAULT_THEME)
  const currentRef = React.useRef<WorkspaceTheme | null>(null)

  const broadcast = (theme: WorkspaceTheme | null): void => {
    currentRef.current = theme
    const vars = theme === null ? {} : themeVars(theme)
    document.querySelectorAll('iframe.dsd-wb-frame').forEach(frame => {
      (frame as HTMLIFrameElement).contentWindow?.postMessage({ ns: 'dsd-ppt', type: 'theme', vars }, '*')
    })
  }

  React.useEffect(() => {
    let alive = true
    api.list().then(next => { if (alive) setItems(next) }).catch((error: unknown) => { if (alive) notify(describeError(error)) })
    return () => { alive = false }
  }, [projectId])

  const pick = (id: string): void => {
    setCustomId(id)
    const theme = items.find(item => item.id === id) ?? null
    broadcast(theme)
    if (theme !== null) setDraft({ ...theme })
  }

  return {
    items, customId, draft, setDraft, pick, broadcast,
    onFrameLoad: (): void => { if (currentRef.current !== null) broadcast(currentRef.current) },
    busy,
    create: () => busyRun(async () => {
      const created = await api.create(draft)
      setItems(next => [...next, created]); setCustomId(created.id); broadcast(created); notify(`已保存风格 ${created.name}`)
    }),
    save: () => busyRun(async () => {
      if (customId === '') { notify('先在列表里选一套，或点新建'); return }
      const updated = await api.update(customId, draft)
      setItems(next => next.map(item => (item.id === updated.id ? updated : item))); broadcast(updated); notify('风格已更新')
    }),
    remove: () => busyRun(async () => {
      if (customId === '') { notify('没有选中要删的风格'); return }
      await api.remove(customId)
      setItems(next => next.filter(item => item.id !== customId)); setCustomId(''); broadcast(null); notify('已删除该风格')
    }),
  }
}

/** 应用方式：直接应用（可撤销）或预览后确认；只存本机 UI 偏好，不进稿。 */
export type WbApplyMode = 'preview' | 'direct'

/** 读取应用方式；无 localStorage 时默认预览确认。 */
export function readApplyMode(): WbApplyMode {
  try {
    return globalThis.localStorage?.getItem('dsd.ppt.applyMode') === 'direct' ? 'direct' : 'preview'
  } catch {
    return 'preview'
  }
}

/** 写入应用方式；存储不可用时静默忽略（不影响改稿）。 */
export function writeApplyMode(mode: WbApplyMode): void {
  try { globalThis.localStorage?.setItem('dsd.ppt.applyMode', mode) } catch { /* 偏好写不进去不影响改稿 */ }
}

/**
 * 直接应用模式：双击命中后立刻发 op 并保留撤销链。
 *
 * @param React - 宿主 React。
 * @param pick - 双击命中状态。
 * @param mode - 当前应用方式。
 * @param apply - op 事务出口。
 */
export function useWbDirectApply(React: ReactApi, pick: { pick: WbPickView | null; pickDraft: string; setPick: (next: WbPickView | null) => void }, mode: WbApplyMode, apply: (ops: Array<Record<string, unknown>>, message: string, slideId?: string) => Promise<void>): void {
  const text = pick.pick?.text ?? ''
  const draft = pick.pickDraft
  React.useEffect(() => {
    if (mode !== 'direct' || pick.pick === null) return
    const match = pick.pick.match
    if (match !== null) {
      const op = pickOp(match, draft)
      void apply([(op as unknown as Record<string, unknown>)], '已直接应用（可撤销）', match.slide.id)
    }
    pick.setPick(null)
  }, [mode, text, draft])
}

