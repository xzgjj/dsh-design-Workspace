/**
 * 工位内联对话的会话状态机（P31-C3）。
 *
 * 从 `inline.ts` 抽出：载入历史、接流式帧、发送/停止、草稿双写。
 * 这里不碰 DOM，也不认识工位版式；组件只拿返回值渲染。
 */

import type { StreamFrame, TurnView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import { appendTurn } from './sse.js'
import { useSendRunner } from './send-loop.js'
import { applyLive, IDLE_LIVE, liveHint, liveTurnOf, pendingTurn, startLive, useLiveClock, type LiveView } from './live.js'
import type { InlineChatDeps, InlineSessionView } from './inline-types.js'
import { projectFromTool } from '../../shared/tool-project.js'
import { recallConversation, rememberConversation } from './registry.js'

/** 流式帧的落点：追加回合、读写实时回合、报错、回读历史。 */
export interface InlineSink {
  append: (turn: TurnView) => void
  /** 读当前实时回合；出错时要固化成部分回合。 */
  live: () => LiveView
  writeLive: (next: LiveView | ((previous: LiveView) => LiveView)) => void
  fail: (message: string) => void
  /** 回合结束后回读历史：拿到宿主生成的真实 conversationId，后续回合才能续上。 */
  refresh: () => void
}

function finishInline(frame: Extract<StreamFrame, { kind: 'done' }>, deps: InlineChatDeps, sink: InlineSink): void {
  const finished = frame.turn
  sink.writeLive(IDLE_LIVE)
  if (finished !== null) sink.append(finished)
  else if (frame.reply !== '') sink.append(pendingTurn('assistant', frame.reply))
  const reply = finished?.text ?? frame.reply
  if (reply !== '') deps.onReply?.(reply)
  // 工具建稿成功才跳工作台：正文里的"已完成"不作数（P33）。
  for (const item of finished?.activity ?? []) {
    const created = projectFromTool(item.name, item.output)
    if (created !== null) {
      deps.onProject?.(created.id, created.kind)
      break
    }
  }
  sink.refresh()
}

function failInline(code: string, message: string, sink: InlineSink): void {
  // 先把已经看到的部分固化成回合，再报错：错误帧不能把正文吞掉。
  const partial = liveTurnOf(sink.live(), 'error')
  if (partial !== null) sink.append(partial)
  sink.writeLive(IDLE_LIVE)
  sink.fail(`${code}: ${message}`)
}

/** 一个流式帧进来：增量并入实时回合，结束帧落成历史，错误帧先固化再报错。 */
function applyInline(frame: StreamFrame, deps: InlineChatDeps, sink: InlineSink): void {
  if (frame.kind === 'delta' || frame.kind === 'run') {
    sink.writeLive(previous => applyLive(previous, frame))
    return
  }
  if (frame.kind === 'done') finishInline(frame, deps, sink)
  else failInline(frame.code, frame.message, sink)
}

/** 草稿：组件内是唯一状态源，写回时同步给外层（跨帧持久化）。 */
function useInlineDraft(deps: InlineChatDeps) {
  const React = deps.React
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
  return { draft, draftRef, writeDraft }
}

/** 会话引导：受控会话直接套用，否则按工位记录恢复或新建。 */
function useBootstrap(
  deps: InlineChatDeps,
  controlled: InlineSessionView | null,
  io: {
    abort: () => void
    writeLive: (next: LiveView) => void
    apply: (view: { conversationId: string; turns: TurnView[] }) => void
    fail: (message: string) => void
  },
): void {
  const React = deps.React
  React.useEffect(() => {
    if (controlled !== null) {
      io.abort()
      io.writeLive(IDLE_LIVE)
      io.apply({ conversationId: controlled.id, turns: controlled.turns })
      if (deps.stationKey !== undefined) rememberConversation(deps.stationKey, controlled.id)
      return undefined
    }
    let alive = true
    const key = deps.stationKey
    const remembered = key === undefined ? '' : recallConversation(key)
    const bootstrap: Promise<{ conversationId: string; turns: TurnView[] }> = key === undefined
      ? deps.chat.loadHistory()
      : remembered === ''
        ? deps.chat.createConversation(deps.workspace)
        : deps.chat.loadHistory(remembered).catch(() => {
          // 宿主上已删除的历史：清掉记录，给这个工位重新开一条，不能落回首页会话。
          rememberConversation(key, '')
          return deps.chat.createConversation(deps.workspace)
        })
    void bootstrap.then(view => {
      if (!alive) return
      io.apply(view)
      if (key !== undefined) rememberConversation(key, view.conversationId)
      deps.onSession?.(view.conversationId)
    }).catch(error => {
      if (alive) io.fail(error instanceof Error ? error.message : String(error))
    })
    return () => {
      alive = false
    }
  }, [controlled?.id])
}

/** 回读历史：拿真实 conversationId；期间又发了一条则丢弃旧快照。 */
function useRefresh(
  deps: InlineChatDeps,
  io: { idRef: { current: string }; seqRef: { current: number }; apply: (view: { conversationId: string; turns: TurnView[] }) => void },
): () => void {
  return (): void => {
    const seq = io.seqRef.current
    void deps.chat.loadHistory(io.idRef.current === '' ? undefined : io.idRef.current).then(view => {
      // 回读期间用户又发了一条：以新回合为准，丢弃旧快照。
      if (io.seqRef.current !== seq) return
      io.apply(view)
      deps.onSession?.(view.conversationId)
    }).catch(() => { /* 回读失败保留本地回合，不把已完成的回复吞掉 */ })
  }
}

/** 用户停止：先本地中止，再把已生成的部分固化成「已停止」回合。 */
function makeStop(args: {
 runner: ReturnType<typeof useSendRunner>
 conversationId: string
 liveRef: { current: LiveView }
 writeLive: (next: LiveView) => void
 setTurns: (next: TurnView[] | ((previous: TurnView[]) => TurnView[])) => void
}): () => void {
 return (): void => {
  args.runner.stop(args.conversationId)
  const partial = liveTurnOf(args.liveRef.current, 'interrupted')
  if (partial !== null) args.setTurns(previous => appendTurn(previous, partial))
  args.writeLive(IDLE_LIVE)
 }
}

/**
 * 发送：默认发草稿；传入文本时发该文本并保留草稿。
 *
 * 后者给批注/示例卡这类"外部写入"用，不能把用户正在打的草稿清掉。
 */
function makeSend(args: {
 deps: InlineChatDeps
 conversationId: string
 runner: ReturnType<typeof useSendRunner>
 seqRef: { current: number }
 liveRef: { current: LiveView }
 sink: InlineSink
 writeLive: (next: LiveView) => void
 setTurns: (next: TurnView[] | ((previous: TurnView[]) => TurnView[])) => void
 setFailure: (message: string) => void
 draftState: ReturnType<typeof useInlineDraft>
}): (text?: string) => void {
 const { deps } = args
 return (text?: string): void => {
  const message = (text === undefined ? args.draftState.draftRef.current : text).trim()
  if (message === '') return
  args.seqRef.current += 1
  const started = args.runner.start({
   message,
   conversationId: args.conversationId,
   onFrame: frame => applyInline(frame, deps, args.sink),
   onFail: detail => {
    const partial = liveTurnOf(args.liveRef.current, 'error')
    if (partial !== null) args.setTurns(previous => appendTurn(previous, partial))
    args.writeLive(IDLE_LIVE)
    args.setFailure(detail)
   },
   onStart: () => {
    args.setFailure('')
    args.writeLive(startLive(Date.now()))
    args.sink.append(pendingTurn('user', message))
    if (text === undefined) args.draftState.writeDraft('')
   },
  })
  if (!started) args.setFailure(deps.t('chat.live.busy'))
 }
}

/** 内联对话状态机：载入历史、接流式帧、发送与取消。 */
export function useInline(deps: InlineChatDeps, controlled: InlineSessionView | null) {
  const React = deps.React
  const [conversationId, setConversationId] = React.useState(controlled?.id ?? '')
  const [turns, setTurns] = React.useState<TurnView[]>(controlled?.turns ?? [])
  const [live, setLiveState] = React.useState<LiveView>(IDLE_LIVE)
  const [failure, setFailure] = React.useState('')
  const runner = useSendRunner(React, deps.chat)
  const liveRef = React.useRef<LiveView>(IDLE_LIVE)
  const writeLive = (next: LiveView | ((previous: LiveView) => LiveView)): void => {
    const value = typeof next === 'function' ? (next as (previous: LiveView) => LiveView)(liveRef.current) : next
    liveRef.current = value
    setLiveState(value)
  }
  const clock = useLiveClock(React, runner.busy)
  const hint = runner.busy ? liveHint(live, clock, deps.t) : ''
  const idRef = React.useRef(conversationId)
  idRef.current = conversationId
  /** 发送序号：回读期间又发了一条时，旧快照不能覆盖新回合。 */
  const seqRef = React.useRef(0)
  const draftState = useInlineDraft(deps)

  // 组件卸载（收起对话）时中止在途流，避免 setState 落在已卸载的树上。
  React.useEffect(() => () => runner.abort(), [])

  /** 一次回读把会话 id 与回合一起更新；受控会话也走这条。 */
  const apply = (view: { conversationId: string; turns: TurnView[] }): void => {
    setConversationId(view.conversationId)
    setTurns(view.turns)
    if (view.conversationId !== '') idRef.current = view.conversationId
  }

  useBootstrap(deps, controlled, {
    abort: () => runner.abort(),
    writeLive: value => writeLive(value),
    apply: view => {
      apply(view)
      setFailure('')
    },
    fail: message => setFailure(message),
  })

  const refresh = useRefresh(deps, { idRef, seqRef, apply })

  const sink: InlineSink = {
    append: turn => setTurns(previous => (turn.id === '' ? previous : appendTurn(previous, turn))),
    live: () => liveRef.current,
    writeLive,
    fail: message => setFailure(message),
    refresh,
  }

  const stop = makeStop({ runner, conversationId, liveRef, writeLive, setTurns })
  const send = makeSend({ deps, conversationId, runner, seqRef, liveRef, sink, writeLive, setTurns, setFailure, draftState })

  return {
    conversationId,
    turns,
    live,
    hint,
    busy: runner.busy,
    failure,
    send,
    stop,
    setFailure,
    draft: draftState.draft,
    writeDraft: draftState.writeDraft,
  }
}
