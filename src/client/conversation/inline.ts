/**
 * 工位内联对话：工位自己的输入卡与消息流，不跳首页、不复制草稿。
 *
 * 与首页共用 `composer-token` / `picker` / 帧解析，因此：
 * - `@` / `/` 同样由输入触发，Esc / 点外部 / 失焦 / 选中都能收起；
 * - 打开工位时载入该会话的全部历史回合（多轮可见）；
 * - 拖入文件后把 `@path` 追加进草稿。
 *
 * 工位消息流在用户仍停在底部时自动跟随流式输出；往上翻历史时暂停。
 */

import type { StreamFrame, TurnView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import type { FilesClient } from './files.js'
import type { SkillCatalogView, SkillRow } from './skills.js'
import { appendTurn } from './sse.js'
import { useSendRunner } from './send-loop.js'
import { replaceToken, quoteMention, type TokenHit } from './composer-token.js'
import { usePicker, renderPicker } from './picker.js'
import { renderMarkdown } from './render-turn.js'
import { restoreCaret } from './composer.js'
import { readFileAsBase64, MAX_DROP_FILE_BYTES } from './files.js'
import type { ReactApi, Translate } from '../types.js'
import { recallConversation, rememberConversation } from './registry.js'

/** 距底部 24px 内视为仍跟随；用户往上翻后不抢滚动。 */
function isNearBottom(scrollTop: number, scrollHeight: number, clientHeight: number): boolean {
 return scrollHeight - scrollTop - clientHeight <= 24
}

function bottomOf(scrollHeight: number): number {
 return scrollHeight
}

/** 工位要打开的一条会话：由工作区面板切过来时作为受控输入。 */
export interface InlineSessionView {
 id: string
 turns: TurnView[]
}

/** 内联对话依赖。 */
export interface InlineChatDeps {
 React: ReactApi
 t: Translate
 chat: ChatClient
 /** 非空时该入口拥有独立会话，不与首页/其他工位复用。 */
 stationKey?: string
 /** 文件引用、拖入与技能清单；缺省时 `@` 只有空列表。 */
 files?: FilesClient
 skills?: (conversationId?: string) => Promise<SkillCatalogView>
 /**
  * 受控草稿的读取函数（不是快照值）。
  *
  * 只在挂载时读一次；之后以组件内的本地状态为准，`onDraft` 负责跨帧持久化。
  */
 readonly readDraft: () => string
 onDraft: (value: string) => void
 /** 外部写草稿（示例卡、切换工位）时通知组件；缺省时只在挂载时读一次。 */
 subscribeDraft?: (listener: (value: string) => void) => () => void
 /** 当前会话变化时通知外层（工作区面板据此高亮当前行）。 */
 onSession?: (id: string) => void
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

interface InlineSink {
 append: (turn: TurnView) => void
 push: (text: string) => void
 clearStream: () => void
 fail: (message: string) => void
 /** 回合结束后回读历史：拿到宿主生成的真实 conversationId，后续回合才能续上。 */
 refresh: () => void
}

function finishInline(frame: Extract<StreamFrame, { kind: 'done' }>, deps: InlineChatDeps, sink: InlineSink): void {
 const finished = frame.turn
 sink.clearStream()
 if (finished !== null) sink.append(finished)
 else if (frame.reply !== '') sink.append(localTurn('assistant', frame.reply))
 const reply = finished?.text ?? frame.reply
 if (reply !== '') deps.onReply?.(reply)
 sink.refresh()
}

function applyInline(frame: StreamFrame, deps: InlineChatDeps, sink: InlineSink): void {
 if (frame.kind === 'delta') sink.push(frame.text)
 else if (frame.kind === 'done') finishInline(frame, deps, sink)
 else if (frame.kind === 'error') {
  sink.fail(`${frame.code}: ${frame.message}`)
  sink.clearStream()
 }
}

/** 内联对话状态机：载入历史、接流式帧、发送与取消。 */
function useInline(deps: InlineChatDeps, controlled: InlineSessionView | null) {
 const React = deps.React
 const [conversationId, setConversationId] = React.useState(controlled?.id ?? '')
 const [turns, setTurns] = React.useState<TurnView[]>(controlled?.turns ?? [])
 const [streaming, setStreaming] = React.useState('')
 const [failure, setFailure] = React.useState('')
 const runner = useSendRunner(React, deps.chat)
 const idRef = React.useRef(conversationId)
 idRef.current = conversationId
 /** 输入框的唯一状态源；受控组件必须由它驱动，不能直接读外部 Map。 */
 const [draft, setDraft] = React.useState(deps.readDraft())
 const draftRef = React.useRef(draft)
 draftRef.current = draft

 const writeDraft = (value: string): void => {
  if (draftRef.current === value) return
  draftRef.current = value
  setDraft(value)
  deps.onDraft(value)
 }

 React.useEffect(() => {
  const subscribe = deps.subscribeDraft
  if (subscribe === undefined) return undefined
  return subscribe(value => {
   if (value === draftRef.current) return
   draftRef.current = value
   setDraft(value)
  })
 }, [])

 React.useEffect(() => {
  if (controlled !== null) {
   setConversationId(controlled.id)
   setTurns(controlled.turns)
   setStreaming('')
   setFailure('')
   if (deps.stationKey !== undefined) rememberConversation(deps.stationKey, controlled.id)
   return undefined
  }
  let alive = true
  const key = deps.stationKey
  const remembered = key === undefined ? '' : recallConversation(key)
  const bootstrap: Promise<{ conversationId: string; turns: TurnView[] }> = key === undefined
   ? deps.chat.loadHistory()
   : remembered === ''
    ? deps.chat.createConversation()
    : deps.chat.loadHistory(remembered).catch(() => {
       // 宿主上已删除的历史：清掉记录，给这个工位重新开一条，不能落回首页会话。
       rememberConversation(key, '')
       return deps.chat.createConversation()
      })
  void bootstrap.then(view => {
   if (!alive) return
   setConversationId(view.conversationId)
   setTurns(view.turns)
   if (key !== undefined) rememberConversation(key, view.conversationId)
   deps.onSession?.(view.conversationId)
  }).catch(error => {
   if (alive) setFailure(error instanceof Error ? error.message : String(error))
  })
  return () => {
   alive = false
  }
 }, [controlled?.id])

 const sink: InlineSink = {
  append: turn => setTurns(previous => (turn.id === '' ? previous : appendTurn(previous, turn))),
  push: text => setStreaming(previous => previous + text),
  clearStream: () => setStreaming(''),
  fail: message => setFailure(message),
  refresh: () => {
   void deps.chat.loadHistory(idRef.current === '' ? undefined : idRef.current).then(view => {
    setConversationId(view.conversationId)
    if (view.conversationId !== '') {
     idRef.current = view.conversationId
     setTurns(view.turns)
     if (deps.stationKey !== undefined) rememberConversation(deps.stationKey, view.conversationId)
    }
    deps.onSession?.(view.conversationId)
   }).catch(() => { /* 回读失败保留本地回合，不把已完成的回复吞掉 */ })
  },
 }

 const stop = (): void => runner.stop(conversationId)

 const send = (): void => {
  const message = draftRef.current.trim()
  if (message === '') return
  runner.start({
   message,
   conversationId,
   onFrame: frame => applyInline(frame, deps, sink),
   onFail: message2 => setFailure(message2),
   onStart: () => {
    setFailure('')
    setStreaming('')
    sink.append(localTurn('user', message))
    writeDraft('')
   },
  })
 }

 return { conversationId, turns, streaming, busy: runner.busy, failure, send, stop, setFailure, draft, writeDraft }
}

function renderRows(deps: InlineChatDeps, state: ReturnType<typeof useInline>): unknown[] {
 const React = deps.React
 const rows = state.turns.map(turn => React.createElement(
  'div',
  { className: 'dsdc-turn', key: turn.id, 'data-role': turn.role },
  React.createElement('div', { className: 'dsdc-turn-head' },
    React.createElement('span', { className: 'dsdc-turn-who' }, turn.role === 'user' ? deps.t('chat.role.user') : deps.t('chat.role.assistant'))),
  turn.role === 'user'
   ? React.createElement('div', { className: 'dsdc-turn-body' }, turn.text)
   : React.createElement('div', { className: 'dsdc-turn-body' }, renderMarkdown(React, turn.text)),
 ))
 if (state.streaming !== '') {
  rows.push(React.createElement(
   'div',
   { className: 'dsdc-turn', key: 'live', 'data-role': 'assistant', 'data-live': 'true' },
   React.createElement('div', { className: 'dsdc-turn-body' }, renderMarkdown(React, state.streaming)),
  ))
 }
 return rows
}

/**
 * 创建内联对话组件。
 *
 * @param deps - React、翻译、对话客户端与回复回调。
 */
export function createInlineChat(deps: InlineChatDeps): unknown {
 return function InlineChat(props: { session?: InlineSessionView | null; onBusy?: (busy: boolean) => void } = {}): unknown {
  const React = deps.React
  const state = useInline(deps, props.session ?? null)
  // 外层工位据此在生成中锁住工作区切换，避免旧流写进新会话。
  React.useEffect(() => {
   props.onBusy?.(state.busy)
  }, [state.busy])
  // 关闭对话会卸载本组件；不把 busy 留成 true，否则工作区会被永久锁住。
  React.useEffect(() => () => {
   props.onBusy?.(false)
  }, [])
  const [dragActive, setDragActive] = React.useState(false)
  const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
  const boxRef = React.useRef<unknown>(null)
  const inputRef = React.useRef<unknown>(null)
  const threadRef = React.useRef<unknown>(null)
  /** 是否仍跟随底部：用户主动往上翻历史时置 false，回到底部恢复。 */
  const stickRef = React.useRef(true)
  const caretRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    stickRef.current = true
  }, [state.conversationId])

  React.useEffect(() => {
    if (!stickRef.current) return
    const node = threadRef.current as { scrollTop: number; scrollHeight: number } | null
    if (node !== null) node.scrollTop = bottomOf(node.scrollHeight)
  }, [state.turns.length, state.streaming])
  const picker = usePicker(React, {
   ...(deps.files === undefined ? {} : { files: deps.files }),
   skills: skillRows,
   boxRef,
   onInsert: (insert: string, token: TokenHit) => {
    const next = replaceToken(state.draft, token, insert)
    caretRef.current = next.caret
    state.writeDraft(next.text)
   },
  })

  React.useEffect(() => {
   if (caretRef.current === null) return
   const caret = caretRef.current
   caretRef.current = null
   restoreCaret(inputRef, caret)
  }, [state.draft])

  // 每次 `/` 菜单展开都拉一次：安装/更新技能后无需重启，失败也能下次重试。
  React.useEffect(() => {
   if (picker.view?.kind !== 'slash' || deps.skills === undefined) return
   let alive = true
   void deps.skills(state.conversationId).then(catalog => {
    if (alive) setSkillRows(catalog.rows)
   }).catch(() => {
    // 目录失败只影响菜单：保留空列表，下次展开重试，输入本身不受影响。
    if (alive) setSkillRows([])
   })
   return () => {
    alive = false
   }
  }, [picker.view?.kind, state.conversationId, deps.skills])

  const importFiles = async (files: FileList | File[]): Promise<void> => {
   if (deps.files === undefined) return
   for (const file of Array.from(files)) {
    if (file.size > MAX_DROP_FILE_BYTES) {
     state.setFailure(`${deps.t('chat.drop.tooLarge')}: ${file.name}`)
     continue
    }
    try {
     const saved = await deps.files.importFile(file.name, await readFileAsBase64(file))
     const draft = state.draft
     state.writeDraft(`${draft}${draft === '' ? '' : ' '}${quoteMention(saved.path)} `)
    } catch (error) {
     state.setFailure(error instanceof Error ? error.message : String(error))
    }
   }
  }

  const onDrop = (event: { preventDefault?: () => void; dataTransfer?: { files?: FileList | null } }): void => {
   event.preventDefault?.()
   setDragActive(false)
   const files = event.dataTransfer?.files
   if (files !== undefined && files !== null) void importFiles(files)
  }

  const leading = deps.onNew === undefined
   ? null
   : React.createElement('button', { type: 'button', className: 'dsdc-ghost', onClick: deps.onNew }, deps.newLabel ?? '')

  return React.createElement(
   'div',
   {
    className: 'dsdc-inline',
    'data-drag': String(dragActive),
    onDragOver: (event: { preventDefault?: () => void }) => {
     event.preventDefault?.()
     setDragActive(true)
    },
    onDragLeave: () => setDragActive(false),
    onDrop,
   },
   state.turns.length === 0 && state.streaming === '' ? null : React.createElement('div', {
    className: 'dsdc-thread',
    ref: threadRef,
    onScroll: (event: unknown) => {
     const node = (event as { currentTarget: { scrollTop: number; scrollHeight: number; clientHeight: number } }).currentTarget
     stickRef.current = isNearBottom(node.scrollTop, node.scrollHeight, node.clientHeight)
    },
   }, ...renderRows(deps, state)),
   state.failure === '' ? null : React.createElement('p', { className: 'dsdc-error' }, state.failure),
   React.createElement(
    'div',
    { className: 'dsdc-composer', ref: boxRef },
    React.createElement(
     'div',
     { className: 'dsdc-box', 'data-drag': String(dragActive), 'data-picker': String(picker.view !== null) },
     dragActive ? React.createElement('div', { className: 'dsdc-drop' }, deps.t('chat.drop.hint')) : null,
     React.createElement('textarea', {
      className: 'dsdc-input',
      rows: 3,
      value: state.draft,
      placeholder: deps.t('chat.placeholder'),
      'aria-label': deps.t('chat.placeholder'),
      ref: inputRef,
      onKeyDown: (event: unknown) => {
       const key = event as { key?: string; shiftKey?: boolean; isComposing?: boolean; preventDefault?: () => void }
       if (picker.onKey(key)) return
       if (key.key !== 'Enter' || key.shiftKey === true || key.isComposing === true) return
       key.preventDefault?.()
       picker.close()
       stickRef.current = true
       state.send()
      },
      onChange: (event: unknown) => {
       const input = event as { target: { value: string; selectionStart?: number | null } }
       state.writeDraft(input.target.value)
       picker.sync(input.target.value, input.target.selectionStart ?? input.target.value.length)
      },
      onKeyUp: (event: unknown) => {
       const node = event as { target: { value: string; selectionStart?: number | null } }
       picker.sync(node.target.value, node.target.selectionStart ?? node.target.value.length)
      },
      onClick: (event: unknown) => {
       const node = event as { target: { value: string; selectionStart?: number | null } }
       picker.sync(node.target.value, node.target.selectionStart ?? node.target.value.length)
      },
      onBlur: () => picker.close(),
     }),
     React.createElement(
      'div',
      { className: 'dsdc-composer-foot' },
      leading,
      React.createElement('span', { className: 'dsdc-tool-hint' }, deps.t('chat.composer.hint')),
      React.createElement('button', {
       type: 'button',
       className: 'dsdc-btn',
       'data-primary': 'true',
       disabled: state.busy ? false : state.draft.trim() === '',
       onClick: () => {
        picker.close()
        if (state.busy) state.stop()
        else {
         stickRef.current = true
         state.send()
        }
       },
      }, deps.t(state.busy ? 'chat.stop' : 'chat.send')),
     ),
     renderPicker({ React, t: deps.t }, picker.view, skillRows, {
      pick: index => picker.pickIndex(index),
      hover: index => {
       if (picker.view === null || picker.view.active === index) return
       picker.move(index - picker.view.active)
      },
     }),
    ),
   ),
  )
 }
}
