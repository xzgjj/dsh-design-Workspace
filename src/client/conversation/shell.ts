/**
 * 薄对话壳（thin dialogue shell）：只有对话、轨迹、统计三页，不搬宿主的逆向工作台。
 *
 * 设计约束（来自 `docs/设计-工作台与工位.md` §2）：
 * 1. 对话栏与首页同宽（720px 居中），首尾留白，不拉满整屏；
 * 2. 右侧会话面板默认收起，展开时挤压对话栏而不是覆盖输入框；
 * 3. 三个页签都在本组件内切换，任何按钮都不跳回首页；
 * 4. 只依赖 `shared/chat-view.ts` 的视图契约，宿主字段变化不影响渲染。
 *
 * 结构分三层：`useDialogue` 管状态与网络，`renderComposer` / `renderSide` 是纯渲染，
 * 外层组件只做装配——避免一个函数同时管状态、协议与排版。
 */

import type { DialogueView, RunEventView, StatsView, StreamFrame, TurnView } from '../../shared/chat-view.js'
import { appendTurn } from './sse.js'
import type { ChatClient } from './chat-client.js'
import { renderComposerRow, useSendRunner } from './send-loop.js'
import type { ReactApi, Translate } from '../types.js'

/** 三个页签：对话正文、运行轨迹、会话统计。 */
type ShellTab = 'chat' | 'trace' | 'stats'

export interface ConversationShellDeps {
  React: ReactApi
  t: Translate
  chat: ChatClient
}

const EMPTY: DialogueView = { conversationId: '', title: '', turns: [] }

function clockOf(at: number): string {
  if (at <= 0) return ''
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function localTurn(role: TurnView['role'], text: string): TurnView {
  return { id: `local-${role}-${Date.now()}`, role, text, at: Date.now(), model: null, context: [], trace: [], stats: null }
}

/** 统计页的一行：标签 + 值，值永远是格式化后的字符串。 */
function statRow(deps: ConversationShellDeps, label: string, value: string): unknown {
  return deps.React.createElement(
    'div',
    { className: 'dsdc-stat-row' },
    deps.React.createElement('span', { className: 'dsdc-stat-label' }, label),
    deps.React.createElement('span', { className: 'dsdc-stat-value' }, value),
  )
}

function statsRows(deps: ConversationShellDeps, stats: StatsView): Array<unknown> {
  return [
    statRow(deps, deps.t('chat.stat.turns'), String(stats.turns)),
    statRow(deps, deps.t('chat.stat.steps'), String(stats.steps)),
    statRow(deps, deps.t('chat.stat.tools'), String(stats.toolCalls)),
    statRow(deps, deps.t('chat.stat.input'), String(stats.inputTokens)),
    statRow(deps, deps.t('chat.stat.output'), String(stats.outputTokens)),
    statRow(deps, deps.t('chat.stat.cache'), String(stats.cacheReadTokens)),
    statRow(deps, deps.t('chat.stat.context'), stats.contextPercent === null ? '—' : `${stats.contextPercent}%`),
    statRow(deps, deps.t('chat.stat.duration'), `${(stats.durationMs / 1000).toFixed(1)}s`),
    statRow(deps, deps.t('chat.stat.speed'), `${stats.tokensPerSecond.toFixed(1)} tok/s`),
  ]
}

function renderStats(deps: ConversationShellDeps, stats: StatsView | null, turns: number): unknown {
  const rows = stats === null ? [statRow(deps, deps.t('chat.stat.turns'), String(turns))] : statsRows(deps, stats)
  return deps.React.createElement('div', { className: 'dsdc-stats' }, ...rows)
}

/** 一条运行事件折成 `标签 / 详情`；未知类型原样退回，不抛错。 */
function traceParts(deps: ConversationShellDeps, event: RunEventView): { label: string; detail: string } {
  switch (event.type) {
    case 'turn':
      return { label: `${deps.t('chat.trace.turn')} ${event.turn}`, detail: event.phase }
    case 'step':
      return { label: `${deps.t('chat.trace.step')} ${event.turn}.${event.step}`, detail: event.phase }
    case 'tool':
      return { label: `${deps.t('chat.trace.tool')} ${event.name}`, detail: event.phase === 'call' ? event.args : event.result ?? '' }
    case 'context':
      return { label: deps.t('chat.trace.context'), detail: event.detail ?? event.label }
    case 'thinking':
      return { label: deps.t('chat.trace.thinking'), detail: event.text.slice(0, 200) }
    case 'stats':
      return { label: deps.t('chat.trace.stats'), detail: `${event.stats.steps} / ${event.stats.toolCalls}` }
  }
}

function renderTrace(deps: ConversationShellDeps, events: RunEventView[]): unknown {
  if (events.length === 0) return deps.React.createElement('p', { className: 'dsdc-empty' }, deps.t('chat.trace.empty'))
  const rows = events.map((event, index) => {
    const parts = traceParts(deps, event)
    return deps.React.createElement(
      'div',
      { className: 'dsdc-trace-row', key: `trace-${index}` },
      deps.React.createElement('span', { className: 'dsdc-trace-time' }, clockOf(event.at)),
      deps.React.createElement('span', { className: 'dsdc-trace-label' }, parts.label),
      deps.React.createElement('span', { className: 'dsdc-trace-detail' }, parts.detail),
    )
  })
  return deps.React.createElement('div', { className: 'dsdc-trace' }, ...rows)
}

function renderTurn(deps: ConversationShellDeps, turn: TurnView): unknown {
  const isUser = turn.role === 'user'
  return deps.React.createElement(
    'div',
    { className: 'dsdc-turn', key: turn.id, 'data-role': turn.role },
    deps.React.createElement(
      'div',
      { className: 'dsdc-turn-head' },
      deps.React.createElement('span', { className: 'dsdc-turn-who' }, isUser ? deps.t('chat.role.user') : deps.t('chat.role.assistant')),
      turn.model === null ? null : deps.React.createElement('span', { className: 'dsdc-turn-model' }, turn.model),
      deps.React.createElement('span', { className: 'dsdc-turn-time' }, clockOf(turn.at)),
    ),
    deps.React.createElement('div', { className: 'dsdc-turn-body' }, turn.text === '' ? deps.t('chat.turn.empty') : turn.text),
  )
}

/** 帧落到状态上的最小接口，作用同 `inline.ts` 的 sink。 */
interface DialogueSink {
  setDialogue: (updater: (view: DialogueView) => DialogueView) => void
  push: (text: string) => void
  clearStream: () => void
  setStats: (stats: StatsView) => void
  pushEvent: (event: RunEventView) => void
  fail: (code: string, message: string) => void
}

function finishFrame(frame: Extract<StreamFrame, { kind: 'done' }>, sink: DialogueSink): void {
  if (frame.stats !== null) sink.setStats(frame.stats)
  const turn: TurnView | null = frame.turn
  if (turn !== null) sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, turn) }))
  else if (frame.reply !== '') sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, localTurn('assistant', frame.reply)) }))
  sink.clearStream()
}

function applyFrame(frame: StreamFrame, sink: DialogueSink): void {
  if (frame.kind === 'delta') sink.push(frame.text)
  else if (frame.kind === 'run') {
    sink.pushEvent(frame.event)
    if (frame.event.type === 'stats') sink.setStats(frame.event.stats)
  } else if (frame.kind === 'done') finishFrame(frame, sink)
  else if (frame.kind === 'error') {
    sink.fail(frame.code, frame.message)
    sink.clearStream()
  }
}

/** 对话状态机：历史、流式帧、发送与取消都收在这里，渲染层只读它的返回值。 */
function useDialogue(deps: ConversationShellDeps) {
  const React = deps.React
  const [dialogue, setDialogue] = React.useState<DialogueView>(EMPTY)
  const [draft, setDraft] = React.useState('')
  const [streaming, setStreaming] = React.useState('')
  const [events, setEvents] = React.useState<RunEventView[]>([])
  const [stats, setStats] = React.useState<StatsView | null>(null)
  const [failure, setFailure] = React.useState<{ code: string; message: string } | null>(null)
  const runner = useSendRunner(React, deps.chat)

  React.useEffect(() => {
    let alive = true
    void deps.chat.loadHistory().then(view => {
      if (alive) setDialogue(view)
    }).catch(() => {
      if (alive) setDialogue(EMPTY)
    })
    return () => {
      alive = false
    }
  }, [])

  const sink: DialogueSink = {
    setDialogue: updater => setDialogue(updater),
    push: text => setStreaming(previous => previous + text),
    clearStream: () => setStreaming(''),
    setStats: value => setStats(value),
    pushEvent: event => setEvents(previous => [...previous, event]),
    fail: (code, message) => setFailure({ code, message }),
  }

  const send = (): void => {
    const message = draft.trim()
    runner.start({
      message,
      conversationId: dialogue.conversationId,
      onFrame: frame => applyFrame(frame, sink),
      onFail: message2 => setFailure({ code: 'STREAM', message: message2 }),
      onStart: () => {
        setFailure(null)
        setStreaming('')
        setEvents([])
        // 用户回合先在本地出现，宿主回写时用同一 id 去重。
        sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, localTurn('user', message)) }))
        setDraft('')
      },
    })
  }

  const stop = (): void => runner.stop(dialogue.conversationId)

  return { dialogue, draft, setDraft, streaming, busy: runner.busy, events, stats, failure, send, stop }
}

function renderComposer(
  deps: ConversationShellDeps,
  state: ReturnType<typeof useDialogue>,
): unknown {
  const React = deps.React
  const failure = state.failure
  return React.createElement(
    'div',
    { className: 'dsdc-composer' },
    failure === null ? null : React.createElement('p', { className: 'dsdc-error' }, `${failure.code}: ${failure.message}`),
    renderComposerRow({
      React,
      value: state.draft,
      onChange: value => state.setDraft(value),
      onSend: state.send,
      onStop: state.stop,
      busy: state.busy,
      placeholder: deps.t('chat.placeholder'),
      sendLabel: deps.t('chat.send'),
      stopLabel: deps.t('chat.stop'),
    }),
    React.createElement('p', { className: 'dsdc-hint' }, deps.t('chat.hint')),
  )
}

function renderSide(deps: ConversationShellDeps, dialogue: DialogueView): unknown {
  const React = deps.React
  const model = dialogue.turns.find(turn => turn.model !== null)?.model ?? deps.t('top.model.none')
  return React.createElement(
    'aside',
    { className: 'dsdc-side', 'data-open': 'true' },
    React.createElement('div', { className: 'dsdc-side-head' }, deps.t('chat.side.title')),
    React.createElement('div', { className: 'dsdc-side-row' }, deps.t('chat.side.conversation'), dialogue.title),
    React.createElement('div', { className: 'dsdc-side-row' }, deps.t('chat.side.model'), model),
    React.createElement('div', { className: 'dsdc-side-row' }, deps.t('chat.side.turns'), String(dialogue.turns.length)),
  )
}

function renderThread(deps: ConversationShellDeps, dialogue: DialogueView, streaming: string): unknown {
  const React = deps.React
  return React.createElement(
    'div',
    { className: 'dsdc-thread' },
    dialogue.turns.length === 0 && streaming === '' ? React.createElement('p', { className: 'dsdc-empty' }, deps.t('chat.empty')) : null,
    ...dialogue.turns.map(turn => renderTurn(deps, turn)),
    streaming === ''
      ? null
      : React.createElement('div', { className: 'dsdc-turn', 'data-role': 'assistant', 'data-live': 'true' },
          React.createElement('div', { className: 'dsdc-turn-body' }, streaming)),
  )
}

function tabButton(deps: ConversationShellDeps, id: ShellTab, active: ShellTab, onPick: (id: ShellTab) => void): unknown {
  const React = deps.React
  return React.createElement(
    'button',
    { key: id, type: 'button', className: 'dsdc-tab', 'data-active': String(active === id), onClick: () => onPick(id) },
    deps.t(`chat.tab.${id}`),
  )
}

/**
 * 创建对话页组件。
 *
 * @param deps - React、翻译与对话客户端。
 * @returns 整页面板里 `home` 页使用的 React 组件。
 */
export function createConversationShell(deps: ConversationShellDeps): unknown {
  return function ConversationShell(): unknown {
    const React = deps.React
    const [tab, setTab] = React.useState<ShellTab>('chat')
    const [panelOpen, setPanelOpen] = React.useState(false)
    const state = useDialogue(deps)
    const body = tab === 'trace' ? renderTrace(deps, state.events)
      : tab === 'stats' ? renderStats(deps, state.stats, state.dialogue.turns.length)
        : null
    return React.createElement(
      'div',
      { className: 'dsdc-root', 'data-panel': String(panelOpen) },
      React.createElement(
        'div',
        { className: 'dsdc-head' },
        React.createElement('div', { className: 'dsdc-tabs' },
          tabButton(deps, 'chat', tab, setTab), tabButton(deps, 'trace', tab, setTab), tabButton(deps, 'stats', tab, setTab)),
        React.createElement(
          'button',
          { type: 'button', className: 'dsdc-side-toggle', 'aria-expanded': String(panelOpen), onClick: () => setPanelOpen(!panelOpen) },
          deps.t(panelOpen ? 'chat.side.hide' : 'chat.side.show'),
        ),
      ),
      React.createElement('div', { className: 'dsdc-body' },
        tab === 'chat' ? renderThread(deps, state.dialogue, state.streaming) : null,
        body,
        panelOpen ? renderSide(deps, state.dialogue) : null),
      tab === 'chat' ? renderComposer(deps, state) : null,
    )
  }
}
