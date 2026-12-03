/**
 * 对话状态机：历史、流式帧、统计、问题轮询、附件与会话切换。
 *
 * 与渲染解耦：这里只产出状态与动作，不知道 React 元素长什么样。
 * 所有"会话换了一条"的动作都走 `apply`，保证消息流、失败条、过程链一起清空。
 */

import type {
  DialogueView,
  PendingQuestionView,
  RunEventView,
  StatsView,
  StreamFrame,
  TurnView,
} from '../../shared/chat-view.js'
import { appendTurn } from './sse.js'
import type { ChatClient } from './chat-client.js'
import { useSendRunner } from './send-loop.js'
import { settleActivity } from './activity.js'
import { applyLive, IDLE_LIVE, liveTurnOf, pendingTurn, startLive, type LiveView } from './live.js'
import { buildAnswers, type QuestionAnswer } from './questions.js'
import type { QuestionsClient } from './questions.js'
import type { SessionHistory, SessionsClient } from './sessions.js'
import { recallConversation, rememberConversation } from './registry.js'
import type { ReactApi } from '../types.js'

/** 首页会话在本地记住的键；工位用 `station:<kind>`，互不覆盖。 */
const HOME_KEY = 'home'

/** 一份附件（已落盘的绝对路径）。 */
export interface Attachment {
  path: string
  name: string
  bytes: number
}

/** 对话状态机依赖。 */
export interface DialogueDeps {
  React: ReactApi
  chat: ChatClient
  questions?: QuestionsClient
  sessions?: SessionsClient
  /** 回合结束后通知外层刷新会话清单。 */
  onSettled?: () => void
}

const EMPTY: DialogueView = { conversationId: '', title: '', turns: [] }

/** 路径含空白或引号时用 `@"..."`，与宿主解析规则一致。 */
export function mentionToken(path: string): string {
  return /[\s"]/u.test(path) ? `@"${path.replace(/"/g, '\\"')}"` : `@${path}`
}

/** 用户消息 + 附件 token；附件为空的回合不额外加空行。 */
export function composeMessage(text: string, attachments: Attachment[]): string {
  const tokens = attachments.map(item => mentionToken(item.path))
  return tokens.length === 0 ? text : `${tokens.join(' ')}${text === '' ? '' : `\n${text}`}`
}

/** 帧落到状态上的最小接口。 */
interface DialogueSink {
  setDialogue: (updater: (view: DialogueView) => DialogueView) => void
  /** 读当前实时回合（出错时要把它固化成部分回合）。 */
  live: () => LiveView
  /** 实时回合：正文与过程行同源更新，结束后整块复位。 */
  writeLive: (next: LiveView | ((previous: LiveView) => LiveView)) => void
  setStats: (stats: StatsView) => void
  pushEvent: (event: RunEventView) => void
  fail: (code: string, message: string) => void
}

function finishFrame(frame: Extract<StreamFrame, { kind: 'done' }>, sink: DialogueSink): void {
  const turn = frame.turn
  if (turn !== null) {
    const settled = turn.activity.length > 0 ? { ...turn, activity: settleActivity(turn.activity) } : turn
    sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, settled) }))
  } else if (frame.reply !== '') {
    sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, pendingTurn('assistant', frame.reply)) }))
  }
  sink.writeLive(IDLE_LIVE)
  if (frame.stats !== null) sink.setStats(frame.stats)
}

function applyFrame(frame: StreamFrame, sink: DialogueSink): void {
  if (frame.kind === 'delta' || frame.kind === 'run') {
    if (frame.kind === 'run') {
      sink.pushEvent(frame.event)
      if (frame.event.type === 'stats') sink.setStats(frame.event.stats)
    }
    sink.writeLive(previous => applyLive(previous, frame))
    return
  }
  if (frame.kind === 'done') {
    finishFrame(frame, sink)
    return
  }
  // 出错时先把已经生成的部分固化成回合，再报错：正文不能因为一个错误帧消失。
  const partial = liveTurnOf(sink.live(), 'error')
  if (partial !== null) sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, partial) }))
  sink.fail(frame.code, frame.message)
  sink.writeLive(IDLE_LIVE)
}

/**
 * 对话状态机。
 *
 * @param deps - React、对话客户端、问题轮询与会话客户端。
 * @returns 状态、动作与加载态。
 */
export function useDialogue(deps: DialogueDeps) {
  const React = deps.React
  const [dialogue, setDialogue] = React.useState<DialogueView>(EMPTY)
  const [draft, setDraft] = React.useState('')
  const [live, setLive] = React.useState<LiveView>(IDLE_LIVE)
  const [events, setEvents] = React.useState<RunEventView[]>([])
  const [stats, setStats] = React.useState<StatsView | null>(null)
  const [failure, setFailure] = React.useState<{ code: string; message: string } | null>(null)
  const [phase, setPhase] = React.useState<'welcome' | 'chat'>('welcome')
  const [attachments, setAttachments] = React.useState<Attachment[]>([])
  const [pendingQuestions, setPendingQuestions] = React.useState<PendingQuestionView[]>([])
  const [switching, setSwitching] = React.useState(false)
  /** 新建会话的同步防重入；按钮双击不能造出两条空会话。 */
  const creatingRef = React.useRef(false)
  const runner = useSendRunner(React, deps.chat)
  /** 发送序号：回读历史期间若又发了一条，旧回读结果必须丢掉，不能覆盖新回合。 */
  const seqRef = React.useRef(0)
  /** 实时回合以 ref 为准再同步到 state：错误帧到达时不会读到上一帧的旧值。 */
  const liveRef = React.useRef<LiveView>(IDLE_LIVE)
  const writeLive = (next: LiveView | ((previous: LiveView) => LiveView)): void => {
    const value = typeof next === 'function' ? (next as (previous: LiveView) => LiveView)(liveRef.current) : next
    liveRef.current = value
    setLive(value)
  }

  /**
   * 换一条会话：消息流、实时回合、失败条一起重置。
   *
   * @param view - 目标会话。
   * @param options - `keepDraft` 用于回合结束后的回读，不能清掉用户正在写的字。
   */
  const apply = (view: DialogueView, options: { keepDraft?: boolean } = {}): void => {
    // 在途流不属于新会话：先本地中止，避免旧 delta 写进新会话。
    runner.abort()
    setDialogue({ conversationId: view.conversationId, title: view.title, turns: view.turns })
    if (view.conversationId !== '') rememberConversation(HOME_KEY, view.conversationId)
    writeLive(IDLE_LIVE)
    setEvents([])
    setStats(null)
    setFailure(null)
    if (options.keepDraft !== true) {
      setDraft('')
      setAttachments([])
    }
    setPhase(view.turns.length > 0 ? 'chat' : 'welcome')
  }

  const applyHistory = (view: SessionHistory, options: { keepDraft?: boolean } = {}): void => apply({ conversationId: view.conversationId, title: view.title, turns: view.turns }, options)

  React.useEffect(() => {
    let alive = true
    const remembered = recallConversation(HOME_KEY)
    const load = remembered === ''
      ? deps.chat.loadHistory()
      : deps.chat.loadHistory(remembered).catch(() => {
          rememberConversation(HOME_KEY, '')
          return deps.chat.createConversation()
        })
    void load.then(view => {
      if (!alive) return
      apply(view)
    }).catch(() => {
      if (alive) apply(EMPTY)
    })
    return () => {
      alive = false
    }
  }, [])

  // 问题轮询：只在对话态开启，避免空转。
  React.useEffect(() => {
    const client = deps.questions
    if (client === undefined || phase !== 'chat') return
    let alive = true
    const tick = (): void => {
      if (!alive) return
      void client.pending(dialogue.conversationId).then(batches => {
        if (alive) setPendingQuestions(batches)
      }).catch(() => {
        // 轮询是增强能力：失败不打扰对话，下一轮再试。
      })
    }
    tick()
    const timer = setInterval(tick, 1500)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [phase, dialogue.conversationId, deps.questions])

  const sink: DialogueSink = {
    setDialogue: updater => setDialogue(updater),
    live: () => liveRef.current,
    writeLive,
    setStats: value => setStats(value),
    pushEvent: event => setEvents(previous => [...previous, event]),
    fail: (code, message) => setFailure({ code, message }),
  }

  /** 宿主的 done 帧不带 conversationId；回读一次拿到真实 id 与标题。 */
  const refresh = (): void => {
    if (deps.sessions === undefined) return
    const seq = seqRef.current
    void deps.sessions.history().then(view => {
      // 回读期间用户又发了一条：以新回合为准，旧快照丢弃。
      if (seqRef.current !== seq) return
      // 回读只换消息流：草稿与附件属于用户，不因一次刷新被清空。
      applyHistory(view, { keepDraft: true })
      deps.onSettled?.()
    }).catch(() => {
      // 回读失败不影响已渲染的回合，下次操作会再读。
    })
  }

  const send = (): void => {
    if (switching) {
      setFailure({ code: 'BUSY', message: '正在切换会话，等切完再发' })
      return
    }
    const message = composeMessage(draft.trim(), attachments)
    if (message.trim() === '') return
    seqRef.current += 1
    const started = runner.start({
      message,
      conversationId: dialogue.conversationId,
      onFrame: frame => {
        applyFrame(frame, sink)
        if (frame.kind === 'done') refresh()
      },
      onFail: text => {
        // 连接层失败同样保留已生成的部分，再报原因。
        const partial = liveTurnOf(liveRef.current, 'error')
        if (partial !== null) setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, partial) }))
        writeLive(IDLE_LIVE)
        setFailure({ code: 'STREAM', message: text })
      },
      onStart: () => {
        setFailure(null)
        setEvents([])
        writeLive(startLive(Date.now()))
        setPhase('chat')
        sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, pendingTurn('user', message)) }))
        setDraft('')
        setAttachments([])
      },
    })
    if (!started) setFailure({ code: 'BUSY', message: '上一回合还在进行，等它结束或点「停止」' })
  }

  /** 用户停止：先本地中止，再把已生成的部分固化成「已停止」回合。 */
  const stop = (): void => {
    runner.stop(dialogue.conversationId)
    const partial = liveTurnOf(liveRef.current, 'interrupted')
    if (partial !== null) setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, partial) }))
    writeLive(IDLE_LIVE)
  }

  const addAttachment = (file: Attachment): void => {
    setAttachments(previous => (previous.some(item => item.path === file.path) ? previous : [...previous, file]))
  }

  const removeAttachment = (path: string): void => {
    setAttachments(previous => previous.filter(item => item.path !== path))
  }

  const answerQuestions = (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled = false): void => {
    const client = deps.questions
    if (client === undefined) return
    void client.respond(batch.conversationId, batch.rpcId, answers, cancelled).then(accepted => {
      if (!accepted) {
        setFailure({ code: 'QUESTION', message: '答案没有被接受，请重试' })
        return
      }
      setPendingQuestions(previous => previous.filter(item => item.rpcId !== batch.rpcId))
    })
  }

  /** 打开指定会话；失败留在当前会话并显示原因。 */
  const open = (id: string): Promise<void> => {
    const client = deps.sessions
    if (client === undefined) return Promise.resolve()
    if (switching || id === dialogue.conversationId) return Promise.resolve()
    setSwitching(true)
    return client.history(id).then(view => applyHistory(view)).catch(error => {
      setFailure({ code: 'SESSION', message: error instanceof Error ? error.message : String(error) })
    }).finally(() => setSwitching(false))
  }

  /** 新建会话：空消息流 + 欢迎态；工作区可为空。 */
  const create = (workspace?: string): void => {
    const client = deps.sessions
    if (client === undefined || creatingRef.current) return
    creatingRef.current = true
    setSwitching(true)
    void client.create(workspace).then(view => {
      applyHistory(view)
      deps.onSettled?.()
    }).catch(error => {
      setFailure({ code: 'SESSION', message: error instanceof Error ? error.message : String(error) })
    }).finally(() => {
      creatingRef.current = false
      setSwitching(false)
    })
  }

  return {
    dialogue,
    draft,
    setDraft,
    live,
    busy: runner.busy,
    switching,
    events,
    stats,
    failure,
    phase,
    setPhase,
    attachments,
    addAttachment,
    removeAttachment,
    pendingQuestions,
    answerQuestions,
    setFailure,
    send,
    stop,
    open,
    create,
    applyHistory,
    refresh,
  }
}
