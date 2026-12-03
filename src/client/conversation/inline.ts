/**
 * 工位内联对话：工位自己的输入框与消息流，不跳首页、不复制草稿。
 *
 * 与首页对话壳共用同一批样式（`dsdc-`）、同一套帧解析（`sse.ts`）与同一套
 * 发送动作（`send-loop.ts`），但不共享状态：工位里的对话属于这个工位，切页不带走它的草稿。
 *
 * 同样按 `useInline`（状态 + 协议）与 `render*`（纯渲染）分层，
 * 任何一层单独替换都不影响另外一层。
 */

import type { StreamFrame, TurnView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import type { ReactApi, Translate } from '../types.js'
import { renderComposerRow, useSendRunner } from './send-loop.js'

export interface InlineChatDeps {
 React: ReactApi
 t: Translate
 chat: ChatClient
 /**
  * 受控草稿的读取函数（不是快照值）。
  *
  * 工位组件由外壳在每次状态变化时重渲染，草稿必须"读最新"，否则示例卡
  * 填进去的字会被上一帧的旧值盖掉。用 getter 也让组件实例可以被缓存，
  * 避免每帧新建组件类型导致输入框重挂、焦点丢失。
  */
 readDraft: () => string
 onDraft: (value: string) => void
  /** 每回合完成后回调，工位据此判断要不要建工程。 */
  onReply?: (text: string) => void
  /** 对话框左下角的次要动作（工位页为「新建」）。 */
  onNew?: () => void
  newLabel?: string
}

function localTurn(role: TurnView['role'], text: string): TurnView {
 return {
  id: `inline-${role}-${Date.now()}`,
  role,
  text,
  at: Date.now(),
  model: null,
  context: [],
  trace: [],
  stats: null,
  activity: [],
  state: 'ok',
  reason: null,
  truncated: false,
 }
}

/** 帧落到状态上的最小接口；拆出来以后协议处理不再和 hook 的 8 个 setter 绑死。 */
interface InlineSink {
 append: (turn: TurnView) => void
 push: (text: string) => void
 clearStream: () => void
 fail: (message: string) => void
}

function finishInline(frame: Extract<StreamFrame, { kind: 'done' }>, deps: InlineChatDeps, sink: InlineSink): void {
 const finished = frame.turn
 sink.clearStream()
 if (finished !== null) sink.append(finished)
 else if (frame.reply !== '') sink.append(localTurn('assistant', frame.reply))
 const reply = finished?.text ?? frame.reply
 if (reply !== '') deps.onReply?.(reply)
}

function applyInline(frame: StreamFrame, deps: InlineChatDeps, sink: InlineSink): void {
 if (frame.kind === 'delta') sink.push(frame.text)
 else if (frame.kind === 'done') finishInline(frame, deps, sink)
 else if (frame.kind === 'error') {
  sink.fail(`${frame.code}: ${frame.message}`)
  sink.clearStream()
 }
}

/** 内联对话状态机：加载历史、接流式帧、发送与取消。 */
function useInline(deps: InlineChatDeps) {
 const React = deps.React
 const [conversationId, setConversationId] = React.useState('')
 const [turns, setTurns] = React.useState<TurnView[]>([])
 const [streaming, setStreaming] = React.useState('')
 const [failure, setFailure] = React.useState('')
 const runner = useSendRunner(React, deps.chat)

 React.useEffect(() => {
  let alive = true
  void deps.chat.loadHistory().then(view => {
   if (alive) setConversationId(view.conversationId)
  }).catch(() => {
   if (alive) setConversationId('')
  })
  return () => {
   alive = false
  }
 }, [])

 const sink: InlineSink = {
  append: turn => setTurns(previous => (turn.id === '' || previous.some(item => item.id === turn.id) ? previous : [...previous, turn])),
  push: text => setStreaming(previous => previous + text),
  clearStream: () => setStreaming(''),
  fail: message => setFailure(message),
 }

 const stop = (): void => runner.stop(conversationId)

 const send = (): void => {
  const message = deps.readDraft().trim()
  runner.start({
   message,
   conversationId,
   onFrame: frame => applyInline(frame, deps, sink),
   onFail: message2 => setFailure(message2),
   onStart: () => {
    setFailure('')
    setStreaming('')
    sink.append(localTurn('user', message))
    deps.onDraft('')
   },
  })
 }

 return { turns, streaming, busy: runner.busy, failure, send, stop }
}

function renderRows(deps: InlineChatDeps, state: ReturnType<typeof useInline>): unknown[] {
 const React = deps.React
 const rows = state.turns.map(turn =>
  React.createElement(
   'div',
   { className: 'dsdc-turn', key: turn.id, 'data-role': turn.role },
   React.createElement('div', { className: 'dsdc-turn-head' },
     React.createElement('span', { className: 'dsdc-turn-who' }, turn.role === 'user' ? deps.t('chat.role.user') : deps.t('chat.role.assistant'))),
   React.createElement('div', { className: 'dsdc-turn-body' }, turn.text),
  ),
 )
 if (state.streaming !== '') {
  rows.push(React.createElement('div', { className: 'dsdc-turn', key: 'live', 'data-role': 'assistant', 'data-live': 'true' },
   React.createElement('div', { className: 'dsdc-turn-body' }, state.streaming)))
 }
 return rows
}

function renderComposer(deps: InlineChatDeps, state: ReturnType<typeof useInline>): unknown {
 const leading = deps.onNew === undefined
  ? null
  : deps.React.createElement('button', {
    type: 'button',
    className: 'dsdc-ghost',
    onClick: deps.onNew,
  }, deps.newLabel ?? '')
 return renderComposerRow({
  React: deps.React,
  rows: 2,
  placeholder: deps.t('chat.placeholder'),
  sendLabel: deps.t('chat.send'),
  stopLabel: deps.t('chat.stop'),
  value: deps.readDraft(),
  onChange: value => deps.onDraft(value),
  onSend: state.send,
  onStop: state.stop,
  busy: state.busy,
  leading,
 })
}

/**
 * 创建内联对话组件。
 *
 * @param deps - React、翻译、对话客户端与回复回调。
 */
export function createInlineChat(deps: InlineChatDeps): unknown {
 return function InlineChat(): unknown {
  const React = deps.React
  const state = useInline(deps)
  return React.createElement(
   'div',
   { className: 'dsdc-inline' },
   React.createElement('div', { className: 'dsdc-thread' }, ...renderRows(deps, state)),
   state.failure === '' ? null : React.createElement('p', { className: 'dsdc-error' }, state.failure),
   renderComposer(deps, state),
  )
 }
}
