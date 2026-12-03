/**
 * 对话状态机：历史、流式帧、统计、问题轮询、附件与会话切换。
 *
 * 与渲染解耦：这里只产出状态与动作，不知道 React 元素长什么样。
 * 所有"会话换了一条"的动作都走 `apply`，保证消息流、失败条、过程链一起清空。
 */

import type {
  ActivityView,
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
import { applyActivity, settleActivity } from './activity.js'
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

function localTurn(role: TurnView['role'], text: string): TurnView {
  return {
    id: `local-${role}-${Date.now()}`,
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
  push: (text: string) => void
  clearStream: () => void
  setStats: (stats: StatsView) => void
  pushEvent: (event: RunEventView) => void
  setLive: (updater: (rows: ActivityView[]) => ActivityView[]) => void
  fail: (code: string, message: string) => void
}

function finishFrame(frame: Extract<StreamFrame, { kind: 'done' }>, sink: DialogueSink): void {
  const turn = frame.turn
  if (turn !== null) {
    const settled = turn.activity.length > 0 ? { ...turn, activity: settleActivity(turn.activity) } : turn
    sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, settled) }))
  } else if (frame.reply !== '') {
    sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, localTurn('assistant', frame.reply)) }))
  }
  sink.clearStream()
  if (frame.stats !== null) sink.setStats(frame.stats)
}

function applyFrame(frame: StreamFrame, sink: DialogueSink): void {
  if (frame.kind === 'delta') sink.push(frame.text)
  else if (frame.kind === 'run') {
    sink.pushEvent(frame.event)
    sink.setLive(rows => applyActivity(rows, frame.event))
    if (frame.event.type === 'stats') sink.setStats(frame.event.stats)
  } else if (frame.kind === 'done') finishFrame(frame, sink)
  else if (frame.kind === 'error') {
    sink.fail(frame.code, frame.message)
    sink.clearStream()
  }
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
  const [streaming, setStreaming] = React.useState('')
  const [liveActivity, setLiveActivity] = React.useState<ActivityView[]>([])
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

  /** 换一条会话：消息流、流式文本、失败条、选中态一起重置。 */
  const apply = (view: DialogueView): void => {
    setDialogue({ conversationId: view.conversationId, title: view.title, turns: view.turns })
    if (view.conversationId !== '') rememberConversation(HOME_KEY, view.conversationId)
    setStreaming('')
    setLiveActivity([])
    setEvents([])
    setStats(null)
    setFailure(null)
    setDraft('')
    setAttachments([])
    setPhase(view.turns.length > 0 ? 'chat' : 'welcome')
  }

  const applyHistory = (view: SessionHistory): void => apply({ conversationId: view.conversationId, title: view.title, turns: view.turns })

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
    push: text => setStreaming(previous => previous + text),
    clearStream: () => setStreaming(''),
    setStats: value => setStats(value),
    pushEvent: event => setEvents(previous => [...previous, event]),
    setLive: updater => setLiveActivity(updater),
    fail: (code, message) => setFailure({ code, message }),
  }

  /** 宿主的 done 帧不带 conversationId；回读一次拿到真实 id 与标题。 */
  const refresh = (): void => {
    if (deps.sessions === undefined) return
    void deps.sessions.history().then(view => {
      applyHistory(view)
      deps.onSettled?.()
    }).catch(() => {
      // 回读失败不影响已渲染的回合，下次操作会再读。
    })
  }

  const send = (): void => {
    if (switching) return
    const message = composeMessage(draft.trim(), attachments)
    if (message.trim() === '') return
    runner.start({
      message,
      conversationId: dialogue.conversationId,
      onFrame: frame => {
        applyFrame(frame, sink)
        if (frame.kind === 'done') refresh()
      },
      onFail: text => setFailure({ code: 'STREAM', message: text }),
      onStart: () => {
        setFailure(null)
        setStreaming('')
        setEvents([])
        setLiveActivity([])
        setPhase('chat')
        sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, localTurn('user', message)) }))
        setDraft('')
        setAttachments([])
      },
    })
  }

  const stop = (): void => runner.stop(dialogue.conversationId)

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
    streaming,
    liveActivity,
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
