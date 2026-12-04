/**
 * 「模型调用」二级页的六个分区（纯渲染，不持有状态）。
 *
 * 分区顺序即用户动手顺序：状态 → 权限 → 接入 → 试调用 → 会话 → 排障。
 * 这里只读上下文、只调回调；请求与状态都在 `bridge-panel.ts`，便于单测单独渲染。
 */

import type {
  BridgeCallView,
  BridgeProbeView,
  BridgeSessionView,
  BridgeSnippetView,
  BridgeToolDescriptor,
  BridgeToolView,
  BridgeView,
} from '../../shared/bridge.js'
import type { Translate } from '../types.js'

export interface InvokeView {
  tool: string
  ok: boolean
  text: string
  code: string | null
  hint: string | null
  durationMs: number
}

/** 分区渲染上下文：一份只读快照 + 一组回调。 */
export interface SectionContext {
  el: (type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown
  t: Translate
  view: BridgeView | null
  sessions: BridgeSessionView[]
  calls: BridgeCallView[]
  snippet: BridgeSnippetView | null
  probe: BridgeProbeView | null
  tool: string
  values: Record<string, string>
  result: InvokeView | null
  running: boolean
  elapsed: number
  busy: string
  enabled: boolean
  state: string
  steps: Array<{ key: string; done: boolean; label: string }>
  effective: number
  toolDef: BridgeToolDescriptor | undefined
}

/** 分区会用到的动作；实现集中在 `bridge-panel.ts`。 */
export interface SectionActions {
  onToggleEnabled(): void
  onProbe(): void
  onCopy(): void
  onRun(): void
  onPickTool(next: string): void
  onField(key: string, value: string): void
  onPreset(mode: 'read' | 'full'): void
  onToggleWrite(): void
  onToggleTool(item: BridgeToolView): void
  onStop(pid: number): void
  onClear(): void
}

function clock(value: number): string {
  const date = new Date(value)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
}

function ago(t: Translate, value: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - value) / 1000))
  return seconds < 60 ? t('set2.bridge.ago.sec', { n: seconds }) : t('set2.bridge.ago.min', { n: Math.round(seconds / 60) })
}

function row(el: SectionContext['el'], label: string, value: unknown): unknown {
  return el('div', { className: 'dsd-set2-row' },
    el('span', { className: 'dsd-set2-row-label' }, label),
    el('strong', { className: 'dsd-set2-row-value' }, value),
  )
}

/** 状态区：开关、三步进度、epoch / 生效数 / 数据目录、自检。 */
export function statusSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, view, probe, busy, enabled, state, steps, effective } = c
  const checks = probe === null ? null : el('div', { className: 'dsd-bridge-checks' },
    ...Object.entries({ settings: probe.checks.settings, catalog: probe.checks.catalog, dataDir: probe.checks.dataDir, cli: probe.checks.cli, node: probe.checks.node })
      .map(([key, pass]) => el('span', { key, className: 'dsd-bridge-check', 'data-pass': String(pass) }, `${pass ? '✓' : '✗'} ${t(`set2.bridge.check.${key}`)}`)),
  )
  return el('section', { className: 'dsd-set2-section dsd-bridge-status' },
    el('div', { className: 'dsd-bridge-head' },
      el('span', { className: 'dsd-bridge-dot', 'data-tone': toneOf(state) }),
      el('h3', null, t('set2.bridge.section.status')),
      el('button', {
        type: 'button', className: 'dsd-btn dsd-bridge-switch', 'data-on': String(enabled), disabled: busy !== '', onClick: a.onToggleEnabled,
      }, enabled ? t('set2.bridge.on') : t('set2.bridge.off')),
    ),
    el('p', { className: 'dsd-set2-note' }, t(`set2.bridge.state.${state}`)),
    el('div', { className: 'dsd-bridge-steps' },
      ...steps.map(step => el('span', { className: 'dsd-bridge-step', key: step.key, 'data-done': String(step.done) }, `${step.done ? '✓' : '○'} ${step.label}`)),
    ),
    el('div', { className: 'dsd-set2-rows' },
      row(el, t('set2.bridge.epoch'), view?.epoch ?? '—'),
      row(el, t('set2.bridge.effective'), `${effective} / ${c.view?.tools.length ?? 0}`),
      row(el, t('set2.bridge.dataDir'), view?.dataDir ?? '—'),
    ),
    el('div', { className: 'dsd-bridge-actions' },
      el('button', { type: 'button', className: 'dsd-btn', disabled: busy !== '', onClick: a.onProbe }, t('set2.bridge.probe')),
      probe === null ? null : el('span', { className: 'dsd-bridge-probe', 'data-tone': probe.ok ? 'ok' : 'bad' },
        probe.ok ? t('set2.bridge.probe.ok') : `${t('set2.bridge.probe.bad')}：${probe.reason ?? 'unknown'}`),
    ),
    checks,
  )
}

function toneOf(state: string): string {
  return ({ off: 'off', armed: 'warm', live: 'ok', degraded: 'warn', broken: 'bad' } as Record<string, string>)[state] ?? 'off'
}

/** 权限区：两个一键方案 + 写类总闸 + 每个工具的单项开关。 */
export function permissionSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, view, busy } = c
  const tools = view?.tools ?? []
  const writeOn = tools.some(item => item.risk === 'write' && item.effective)
  return el('section', { className: 'dsd-set2-section' },
    el('h3', null, t('set2.bridge.section.permissions')),
    el('div', { className: 'dsd-bridge-presets' },
      el('button', { type: 'button', className: 'dsd-btn', disabled: busy !== '', onClick: () => a.onPreset('read') }, t('set2.bridge.preset.read')),
      el('button', { type: 'button', className: 'dsd-btn', disabled: busy !== '', onClick: () => a.onPreset('full') }, t('set2.bridge.preset.full')),
    ),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.permissions.note')),
    el('div', { className: 'dsd-bridge-row' },
      el('span', { className: 'dsd-set2-row-label' }, t('set2.bridge.allowWrite')),
      el('button', { type: 'button', className: 'dsd-btn dsd-bridge-switch', 'data-on': String(writeOn), disabled: busy !== '', onClick: a.onToggleWrite },
        writeOn ? t('set2.bridge.on') : t('set2.bridge.off')),
    ),
    ...tools.map(item => el('div', { className: 'dsd-bridge-tool', key: item.id, 'data-on': String(item.effective) },
      el('div', { className: 'dsd-bridge-tool-main' },
        el('span', { className: 'dsd-bridge-tool-title' }, item.title),
        el('span', { className: 'dsd-bridge-tool-id' }, item.id),
        el('span', { className: 'dsd-bridge-tool-risk', 'data-risk': item.risk }, item.risk === 'write' ? t('set2.bridge.risk.write') : t('set2.bridge.risk.read')),
      ),
      el('span', { className: 'dsd-bridge-tool-summary' }, item.summary),
      item.dependency === null ? null : el('span', { className: 'dsd-bridge-tool-note' }, t('set2.bridge.dependency', { reason: item.dependency })),
      el('button', { type: 'button', className: 'dsd-btn dsd-bridge-switch', 'data-on': String(item.allowed), disabled: busy !== '', onClick: () => a.onToggleTool(item) },
        item.allowed ? t('set2.bridge.on') : t('set2.bridge.off')),
    )),
  )
}

/** 接入区：MCP JSON 与 PowerShell 两种粘贴形态。 */
export function snippetSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, snippet, enabled } = c
  return el('section', { className: 'dsd-set2-section' },
    el('h3', null, t('set2.bridge.section.connect')),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.connect.note')),
    el('pre', { className: 'dsd-bridge-code' }, snippet?.json ?? t('set2.bridge.connect.empty')),
    el('div', { className: 'dsd-bridge-actions' },
      el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: a.onCopy, disabled: !enabled }, t('set2.bridge.copy')),
    ),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.connect.restart')),
    el('pre', { className: 'dsd-bridge-code' }, snippet?.ps1 ?? ''),
  )
}

/** 事件取字符串值；测试替身可能没有真实 DOM 事件。 */
function eventValue(event: Record<string, unknown>, fallback: string): string {
  return String((event.target as { value?: string } | undefined)?.value ?? fallback)
}

type BridgeProp = { description?: string; type?: string }

/** 工具下拉：只负责选择，合法性由动作层判断。 */
function toolPicker(c: SectionContext, a: SectionActions): unknown {
  const { el, t, view, tool } = c
  return el('div', { className: 'dsd-bridge-row' },
    el('span', { className: 'dsd-set2-row-label' }, t('set2.bridge.call.tool')),
    el('select', {
      className: 'dsd-new-input', value: tool,
      onChange: (event: Record<string, unknown>) => a.onPickTool(eventValue(event, tool)),
    }, ...(view?.tools ?? []).map(item => el('option', { key: item.id, value: item.id }, `${item.title} · ${item.id}`))),
  )
}

/** 单个参数控件：boolean 出下拉，array 给提示，其余单行输入。 */
function argField(c: SectionContext, a: SectionActions, key: string, prop: BridgeProp): unknown {
  const { el, t, values } = c
  const boolean = prop.type === 'boolean'
  const value = values[key] ?? (boolean ? 'false' : '')
  return el('label', { className: 'dsd-set2-field', key },
    el('span', null, `${key} · ${prop.description}`),
    boolean
      ? el('select', {
          className: 'dsd-new-input', value,
          onChange: (event: Record<string, unknown>) => a.onField(key, eventValue(event, 'false')),
        }, el('option', { value: 'false' }, 'false'), el('option', { value: 'true' }, 'true'))
      : el('input', {
          className: 'dsd-new-input', value,
          placeholder: prop.type === 'array' ? t('set2.bridge.call.arrayHint') : '',
          onChange: (event: Record<string, unknown>) => a.onField(key, eventValue(event, '')),
        }),
  )
}

/** 参数表单；没选工具或 schema 无字段时整块不出现。 */
function argForm(c: SectionContext, a: SectionActions): unknown {
  const { el, toolDef } = c
  if (toolDef === undefined) return null
  const fields = Object.entries(toolDef.inputSchema.properties) as Array<[string, BridgeProp]>
  if (fields.length === 0) return null
  return el('div', { className: 'dsd-bridge-form' }, ...fields.map(([key, prop]) => argField(c, a, key, prop)))
}

/** 运行按钮与未启用提示。 */
function callActions(c: SectionContext, a: SectionActions): unknown {
  const { el, t, running, elapsed, enabled } = c
  return el('div', { className: 'dsd-bridge-actions' },
    el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: running || !enabled, onClick: a.onRun },
      running ? t('set2.bridge.call.running', { s: (elapsed / 1000).toFixed(1) }) : t('set2.bridge.call.run')),
    enabled ? null : el('span', { className: 'dsd-bridge-probe', 'data-tone': 'warn' }, t('set2.bridge.call.needOn')),
  )
}

/** 结果三行：状态 / hint / 原文。 */
function resultPanel(c: SectionContext): unknown {
  const { el, t, result } = c
  if (result === null) return null
  return el('div', { className: 'dsd-bridge-result', 'data-tone': result.ok ? 'ok' : 'bad' },
    el('div', { className: 'dsd-bridge-result-head' },
      el('strong', null, result.ok ? t('set2.bridge.call.ok') : t('set2.bridge.call.fail')),
      el('span', null, `${result.durationMs} ms`),
      result.code === null ? null : el('span', { className: 'dsd-bridge-code-tag' }, result.code),
    ),
    result.hint === null ? null : el('p', { className: 'dsd-bridge-hint' }, result.hint),
    el('pre', { className: 'dsd-bridge-code' }, result.text),
  )
}

/** 试调用区：按 schema 出表单，结果三行（状态 / hint / JSON）。 */
export function callSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, toolDef } = c
  return el('section', { className: 'dsd-set2-section' },
    el('h3', null, t('set2.bridge.section.call')),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.call.note')),
    toolPicker(c, a),
    argForm(c, a),
    toolDef?.risk === 'write' ? el('p', { className: 'dsd-set2-note dsd-bridge-warn' }, t('set2.bridge.call.writeWarn')) : null,
    callActions(c, a),
    resultPanel(c),
  )
}

/** 会话区：live/stale/foreign 计数 + 每行 pid / 态 / 心跳 / 结束请求。 */
export function sessionSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, view, sessions } = c
  return el('section', { className: 'dsd-set2-section' },
    el('h3', null, t('set2.bridge.section.sessions')),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.sessions.note')),
    el('div', { className: 'dsd-bridge-steps' },
      el('span', { className: 'dsd-bridge-step dsd-bridge-step-static' }, `${t('set2.bridge.sessions.live')} ${view?.sessions.live ?? 0}`),
      el('span', { className: 'dsd-bridge-step dsd-bridge-step-static' }, `${t('set2.bridge.sessions.stale')} ${view?.sessions.stale ?? 0}`),
      el('span', { className: 'dsd-bridge-step dsd-bridge-step-static' }, `${t('set2.bridge.sessions.foreign')} ${view?.sessions.foreign ?? 0}`),
    ),
    sessions.length === 0
      ? el('p', { className: 'dsd-set2-note' }, t('set2.bridge.sessions.empty'))
      : el('div', { className: 'dsd-bridge-sessions' },
          ...sessions.map(item => el('div', { className: 'dsd-bridge-session', key: item.pid },
            el('span', { className: 'dsd-bridge-session-pid' }, `#${item.pid}`),
            el('span', { className: 'dsd-bridge-session-state', 'data-state': item.state }, t(`set2.bridge.session.${item.state}`)),
            el('span', { className: 'dsd-bridge-session-meta' }, `${item.calls} ${t('set2.bridge.sessions.calls')} · ${ago(t, item.lastBeatAt, Date.now())}`),
            el('span', { className: 'dsd-bridge-session-epoch' }, item.epoch),
            item.state === 'foreign' || item.state === 'stale'
              ? null
              : el('button', { type: 'button', className: 'dsd-btn', onClick: () => a.onStop(item.pid) }, t('set2.bridge.sessions.stop')),
          )),
        ),
  )
}

/** 排障区：日志路径 + 最近 12 条调用 + 清空。 */
export function diagnoseSection(c: SectionContext, a: SectionActions): unknown {
  const { el, t, view, calls } = c
  return el('section', { className: 'dsd-set2-section' },
    el('h3', null, t('set2.bridge.section.diagnose')),
    el('p', { className: 'dsd-set2-note' }, t('set2.bridge.diagnose.note')),
    row(el, t('set2.bridge.diagnose.log'), `${view?.dataDir ?? ''}/bridge/calls`),
    calls.length === 0
      ? el('p', { className: 'dsd-set2-note' }, t('set2.bridge.diagnose.empty'))
      : el('div', { className: 'dsd-bridge-calls' },
          ...calls.slice(0, 12).map((item, index) => el('div', { className: 'dsd-bridge-call', key: `${item.at}-${index}`, 'data-ok': String(item.ok) },
            el('span', { className: 'dsd-bridge-call-time' }, clock(item.at)),
            el('span', { className: 'dsd-bridge-call-tool' }, item.tool),
            el('span', { className: 'dsd-bridge-call-meta' }, `${item.durationMs} ms · ${item.bytes} B${item.truncated ? ' · 截断' : ''}`),
            el('span', { className: 'dsd-bridge-call-code' }, item.ok ? 'OK' : (item.code ?? 'ERR')),
          )),
        ),
    el('div', { className: 'dsd-bridge-actions' },
      el('button', { type: 'button', className: 'dsd-btn', onClick: a.onClear }, t('set2.bridge.diagnose.clear')),
    ),
  )
}