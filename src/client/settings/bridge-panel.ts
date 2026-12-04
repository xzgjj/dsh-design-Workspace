/**
 * 「模型调用」二级页（P22-4）：开关、权限、接入片段、试调用、会话、排障。
 *
 * 六个分区对应六件事，顺序即用户动手顺序：先开（状态）→ 再放权（权限）→
 * 再接客户端（接入）→ 然后验一次（试调用）→ 平时看谁连着（会话）→ 出事查账（排障）。
 * 所有写操作都先落服务端再回读视图，界面不做乐观猜测——开关是安全边界，不能"看起来关了"。
 */

import { findBridgeTool, type BridgeCallView, type BridgeOutcome, type BridgeProbeView, type BridgeSessionView, type BridgeSnippetView, type BridgeView } from '../../shared/bridge.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { API_PREFIX } from '../../shared/api-paths.js'
import { callSection, diagnoseSection, permissionSection, sessionSection, snippetSection, statusSection, type InvokeView, type SectionActions, type SectionContext } from './bridge-sections.js'

const API = API_PREFIX

export interface BridgePanelProps {
  onBack: () => void
}

interface Envelope<T> {
  ok?: boolean
  data?: T
  error?: { code?: string; message?: string; hint?: string }
}

/** 状态灯配色：关=灰、已开待连=琥珀、连着=绿、降级=黄、故障=红。 */
export const BRIDGE_STATE_TONE: Record<string, string> = {
  off: 'off',
  armed: 'warm',
  live: 'ok',
  degraded: 'warn',
  broken: 'bad',
}

function bodyOf<T>(body: unknown): T | null {
  const envelope = body as Envelope<T> | null
  return envelope?.ok === true && envelope.data !== undefined ? envelope.data : null
}

async function readJson<T>(fetchImpl: FetchLike, path: string, init?: Record<string, unknown>): Promise<T | null> {
  const response = await fetchImpl(`${API}${path}`, { cache: 'no-store', ...init })
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as Envelope<T> | null
    const error = body?.error
    throw Object.assign(new Error(error?.message ?? `HTTP ${response.status}`), { code: error?.code ?? 'HTTP_ERROR', hint: error?.hint ?? null })
  }
  return bodyOf<T>(await response.json())
}

function valuesOf(toolId: string): Record<string, string> {
  const tool = findBridgeTool(toolId)
  const init: Record<string, string> = {}
  if (tool === undefined) return init
  for (const [key, prop] of Object.entries(tool.inputSchema.properties)) {
    init[key] = prop.default === undefined ? (prop.type === 'boolean' ? 'false' : '') : String(prop.default)
  }
  return init
}

/** 表单字符串 → 参数对象；空值不传，让 schema 默认生效。 */
export function argsOf(toolId: string, values: Record<string, string>): Record<string, unknown> {
  const tool = findBridgeTool(toolId)
  if (tool === undefined) return {}
  const out: Record<string, unknown> = {}
  for (const [key, prop] of Object.entries(tool.inputSchema.properties)) {
    const raw = values[key]
    if (raw === undefined || raw === '') continue
    if (prop.type === 'boolean') out[key] = raw === 'true'
    else if (prop.type === 'number' || prop.type === 'integer') out[key] = Number(raw)
    else if (prop.type === 'array') out[key] = raw.split(',').map(item => item.trim()).filter(item => item !== '')
    else out[key] = raw
  }
  return out
}

type Setter<T> = (value: T) => void

interface PanelData {
  view: BridgeView | null
  setView: Setter<BridgeView | null>
  sessions: BridgeSessionView[]
  setSessions: Setter<BridgeSessionView[]>
  calls: BridgeCallView[]
  setCalls: Setter<BridgeCallView[]>
  snippet: BridgeSnippetView | null
  probe: BridgeProbeView | null
  setProbe: Setter<BridgeProbeView | null>
  busy: string
  setBusy: Setter<string>
  toast: { tone: string; text: string } | null
  setToast: Setter<{ tone: string; text: string } | null>
  copied: boolean
  setCopied: Setter<boolean>
  tool: string
  setTool: Setter<string>
  values: Record<string, string>
  setValues: Setter<Record<string, string>>
  running: boolean
  setRunning: Setter<boolean>
  elapsed: number
  setElapsed: Setter<number>
  result: InvokeView | null
  setResult: Setter<InvokeView | null>
  refresh: () => Promise<void>
}

/** 状态与首次加载：一次并发拉视图 / 会话 / 记录 / 片段 / 自检，然后 4s 轮询。 */
function usePanelData(deps: { React: ReactApi; t: Translate; fetchImpl: FetchLike }): PanelData {
  const { React, t, fetchImpl } = deps
  const [view, setView] = React.useState<BridgeView | null>(null)
  const [sessions, setSessions] = React.useState<BridgeSessionView[]>([])
  const [calls, setCalls] = React.useState<BridgeCallView[]>([])
  const [snippet, setSnippet] = React.useState<BridgeSnippetView | null>(null)
  const [probe, setProbe] = React.useState<BridgeProbeView | null>(null)
  const [busy, setBusy] = React.useState('')
  const [toast, setToast] = React.useState<{ tone: string; text: string } | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [tool, setTool] = React.useState('des_design_info')
  const [values, setValues] = React.useState<Record<string, string>>(valuesOf('des_design_info'))
  const [running, setRunning] = React.useState(false)
  const [elapsed, setElapsed] = React.useState(0)
  const [result, setResult] = React.useState<InvokeView | null>(null)

  const refresh = async (): Promise<void> => {
    const next = await readJson<BridgeView>(fetchImpl, '/bridge')
    if (next !== null) setView(next)
    const list = await readJson<{ items: BridgeSessionView[] }>(fetchImpl, '/bridge/sessions')
    setSessions(list?.items ?? [])
    const log = await readJson<{ items: BridgeCallView[] }>(fetchImpl, '/bridge/calls?limit=30')
    setCalls(log?.items ?? [])
  }

  React.useEffect(() => {
    void refresh().catch(() => setToast({ tone: 'bad', text: t('set2.bridge.loadFail') }))
    void readJson<BridgeSnippetView>(fetchImpl, '/bridge/snippet').then(next => setSnippet(next)).catch(() => undefined)
    // 进页先自检一次环境（设置/目录/CLI/Node），省掉"先点一下探测"的前置动作；失败按未通过展示。
    void readJson<BridgeProbeView>(fetchImpl, '/bridge/probe', { method: 'POST' }).then(next => { if (next !== null) setProbe(next) }).catch(() => undefined)
    const timer = setInterval(() => { void refresh().catch(() => undefined) }, 4000)
    return () => clearInterval(timer)
  }, [])

  React.useEffect(() => {
    if (!running) return undefined
    const started = Date.now()
    setElapsed(0)
    const timer = setInterval(() => setElapsed(Date.now() - started), 100)
    return () => clearInterval(timer)
  }, [running])

  return {
    view, setView, sessions, setSessions, calls, setCalls, snippet, probe, setProbe,
    busy, setBusy, toast, setToast, copied, setCopied, tool, setTool, values, setValues,
    running, setRunning, elapsed, setElapsed, result, setResult, refresh,
  }
}

/** 试调用：把一次 invoke 的结果翻成三段式视图，不把异常抛到界面。 */
async function invokeOnce(fetchImpl: FetchLike, tool: string, args: Record<string, unknown>, confirm: boolean): Promise<InvokeView> {
  try {
    const body = { tool, args, ...(confirm ? { confirm: true } : {}) }
    const data = await readJson<{ result: BridgeOutcome }>(fetchImpl, '/bridge/invoke', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const outcome = data?.result
    if (outcome === undefined || outcome === null) return { tool, ok: false, text: '回执为空', code: 'EMPTY', hint: '服务端没有返回 result', durationMs: 0 }
    if (outcome.ok) return { tool, ok: true, text: JSON.stringify(outcome.data, null, 2), code: null, hint: null, durationMs: outcome.meta.durationMs }
    return { tool, ok: false, text: JSON.stringify(outcome.error, null, 2), code: outcome.error.code, hint: outcome.error.hint ?? null, durationMs: outcome.meta.durationMs }
  } catch (error) {
    const failure = error as { code?: string; message?: string; hint?: string }
    return { tool, ok: false, text: failure.message ?? String(error), code: failure.code ?? 'INTERNAL', hint: failure.hint ?? null, durationMs: 0 }
  }
}

/** 动作集合：写操作一律"先落盘再回读"，失败只提示，不改本地视图。 */
function usePanelActions(deps: { t: Translate; fetchImpl: FetchLike }, d: PanelData) {
  const { t, fetchImpl } = deps
  const patchBridge = async (body: Record<string, unknown>): Promise<void> => {
    d.setBusy('patch')
    try {
      const next = await readJson<BridgeView>(fetchImpl, '/bridge', {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      })
      if (next !== null) d.setView(next)
      d.setToast({ tone: 'ok', text: t('set2.bridge.saved') })
    } catch (error) {
      const failure = error as { code?: string; message?: string }
      d.setToast({ tone: 'bad', text: `${failure.code ?? ''} ${failure.message ?? ''}`.trim() })
    } finally {
      d.setBusy('')
      void d.refresh().catch(() => undefined)
    }
  }
  const toggleTool = (item: { id: string; allowed: boolean }): void => {
    const allow = Object.fromEntries((d.view?.tools ?? []).map(entry => [entry.id, entry.id === item.id ? !item.allowed : entry.allowed]))
    void patchBridge({ allow })
  }
  const preset = (mode: 'read' | 'full'): void => {
    const tools = d.view?.tools ?? []
    const allow = mode === 'read' ? tools.filter(item => item.risk === 'read').map(item => item.id) : tools.map(item => item.id)
    void patchBridge({ enabled: true, allow, allowWrite: mode === 'full' })
  }
  const runProbe = async (): Promise<void> => {
    d.setBusy('probe')
    try {
      const next = await readJson<BridgeProbeView>(fetchImpl, '/bridge/probe', { method: 'POST' })
      if (next !== null) d.setProbe(next)
    } catch (error) {
      d.setProbe({ ok: false, checks: { settings: false, catalog: false, dataDir: false, cli: false, node: false, nodeVersion: '', libraryEntry: null }, reason: (error as { message?: string }).message ?? t('set2.bridge.probe.fail') })
    } finally {
      d.setBusy('')
      void d.refresh().catch(() => undefined)
    }
  }
  const runCall = async (): Promise<void> => {
    const toolDef = findBridgeTool(d.tool)
    if (toolDef === undefined) return
    d.setRunning(true)
    d.setResult(null)
    d.setResult(await invokeOnce(fetchImpl, d.tool, argsOf(d.tool, d.values), toolDef.risk === 'write'))
    d.setRunning(false)
    void d.refresh().catch(() => undefined)
  }
  const copySnippet = (): void => {
    const text = d.snippet?.json ?? ''
    void navigator.clipboard?.writeText(text).then(() => {
      d.setCopied(true)
      d.setToast({ tone: 'ok', text: t('set2.bridge.copied') })
    }).catch(() => d.setToast({ tone: 'warn', text: t('set2.bridge.copyFail') }))
  }
  const stopSession = async (pid: number): Promise<void> => {
    try {
      await readJson(fetchImpl, `/bridge/sessions/${pid}/stop`, { method: 'POST' })
      d.setToast({ tone: 'ok', text: t('set2.bridge.stop.sent') })
    } catch (error) {
      d.setToast({ tone: 'bad', text: (error as { message?: string }).message ?? t('set2.bridge.stop.fail') })
    }
    void d.refresh().catch(() => undefined)
  }
  const clearCalls = async (): Promise<void> => {
    await readJson(fetchImpl, '/bridge/calls', { method: 'DELETE' }).catch(() => null)
    void d.refresh().catch(() => undefined)
  }
  const actions: SectionActions = {
    onToggleEnabled: () => { void patchBridge({ enabled: !(d.view?.enabled === true) }) },
    onProbe: () => { void runProbe() },
    onCopy: copySnippet,
    onRun: () => { void runCall() },
    onPickTool: (next) => { d.setTool(next); d.setValues(valuesOf(next)); d.setResult(null) },
    onField: (key, value) => d.setValues({ ...d.values, [key]: value }),
    onPreset: preset,
    onToggleWrite: () => {
      const anyWrite = (d.view?.tools ?? []).some(item => item.risk === 'write' && item.allowed)
      void patchBridge({ allowWrite: !anyWrite })
    },
    onToggleTool: toggleTool,
    onStop: (pid) => { void stopSession(pid) },
    onClear: () => { void clearCalls() },
  }
  return actions
}

/**
 * 造「模型调用」面板组件。
 *
 * @param deps - React、翻译与已绑定全局的 fetch。
 */
export function createBridgePanel(deps: { React: ReactApi; t: Translate; fetchImpl: FetchLike }) {
  return function BridgePanel(props: BridgePanelProps): unknown {
    const { React, t } = deps
    const data = usePanelData(deps)
    const actions = usePanelActions(deps, data)
    const state = data.view?.state ?? 'off'
    const enabled = data.view?.enabled === true
    const effective = (data.view?.tools ?? []).filter(item => item.effective).length
    const steps = [
      { key: 'on', done: enabled, label: t('set2.bridge.step.on') },
      { key: 'copy', done: data.copied, label: t('set2.bridge.step.copy') },
      { key: 'call', done: data.calls.some(item => item.sessionId === 'ui' && item.ok), label: t('set2.bridge.step.call') },
    ]
    const context: SectionContext = {
      el: React.createElement, t, view: data.view, sessions: data.sessions, calls: data.calls,
      snippet: data.snippet, probe: data.probe, tool: data.tool, values: data.values, result: data.result,
      running: data.running, elapsed: data.elapsed, busy: data.busy, enabled, state, steps, effective,
      toolDef: findBridgeTool(data.tool),
    }
    return React.createElement('div', { className: 'dsd-bridge-page' },
      React.createElement('div', { className: 'dsd-bridge-top' },
        React.createElement('button', { type: 'button', className: 'dsd-btn dsd-bridge-back', onClick: props.onBack }, `← ${t('set2.bridge.back')}`),
        React.createElement('h2', null, t('set2.bridge.title')),
        data.toast === null ? null : React.createElement('span', { className: 'dsd-bridge-toast', 'data-tone': data.toast.tone }, data.toast.text),
      ),
      statusSection(context, actions),
      permissionSection(context, actions),
      snippetSection(context, actions),
      callSection(context, actions),
      sessionSection(context, actions),
      diagnoseSection(context, actions),
    )
  }
}
