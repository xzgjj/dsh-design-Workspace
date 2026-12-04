/**
 * 工位内联对话：工位自己的输入卡与消息流，不跳首页、不复制草稿。
 *
 * 与首页共用 `composer-token` / `picker` / `sse` / `live` / `render-turn`，因此：
 * - `@` / `/` 同样由输入触发，Esc / 点外部 / 失焦 / 选中都能收起；
 * - 打开工位时载入该会话的全部历史回合（多轮可见）；
 * - 思考与工具执行与首页同一条过程链，运行期有秒表提示，不再“只剩正文”；
 * - 拖入文件后把 `@path` 追加进草稿。
 *
 * 工位消息流在用户仍停在底部时自动跟随流式输出；往上翻历史时暂停。
 */

import type { StreamFrame, TurnView, PendingQuestionView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import type { QuestionsClient, QuestionAnswer } from './questions.js'
import type { FilesClient } from './files.js'
import type { SkillCatalogView, SkillRow } from './skills.js'
import { appendTurn } from './sse.js'
import { useSendRunner } from './send-loop.js'
import { applyLive, IDLE_LIVE, liveHint, liveTurnOf, pendingTurn, startLive, useLiveClock, type LiveView } from './live.js'
import { renderInlineRows } from './inline-view.js'
import { renderInlineComposer } from './inline-composer.js'
import { createActivityGroup } from './render-turn.js'
import { createQuestionCard } from './question-card.js'
import { questionNavElement } from './question-nav.js'
import { replaceToken, quoteMention, type TokenHit } from './composer-token.js'
import { usePicker } from './picker.js'
import { restoreCaret } from './composer.js'
import { readFileAsBase64, MAX_DROP_FILE_BYTES } from './files.js'
import { bottomOf, isNearBottom, scrollNodeOf } from './scroll.js'
import type { ReactApi, Translate } from '../types.js'
import { recallConversation, rememberConversation } from './registry.js'

/** 工位要打开的一条会话：由工作区面板切过来时作为受控输入。 */
export interface InlineSessionView {
  id: string
  turns: TurnView[]
}

/** 交给外层的发送面：批注面板发消息时不用再经过草稿。 */
export interface InlineApi {
  conversationId: string
  busy: boolean
  send: (text?: string) => void
}

/** 内联对话依赖。 */
export interface InlineChatDeps {
  React: ReactApi
  t: Translate
  chat: ChatClient
  /** 主动提问卡片；缺省时工位只显示工具行，不弹选择卡。 */
  questions?: QuestionsClient
  /** 非空时该入口拥有独立会话，不与首页/其他工位复用。 */
  stationKey?: string
  /** 新会话要绑定的工程工作区绝对路径；用于让模型在正确目录里读改页面。 */
  workspace?: string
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
  /** 挂载/切会话后把发送面交给外层；批注与示例卡据此直接写入本会话。 */
  onReady?: (api: InlineApi) => void
}

interface InlineSink {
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
  sink.refresh()
}

function failInline(code: string, message: string, sink: InlineSink): void {
  // 先把已经看到的部分固化成回合，再报错：错误帧不能把正文吞掉。
  const partial = liveTurnOf(sink.live(), 'error')
  if (partial !== null) sink.append(partial)
  sink.writeLive(IDLE_LIVE)
  sink.fail(`${code}: ${message}`)
}

function applyInline(frame: StreamFrame, deps: InlineChatDeps, sink: InlineSink): void {
  if (frame.kind === 'delta' || frame.kind === 'run') {
    sink.writeLive(previous => applyLive(previous, frame))
    return
  }
  if (frame.kind === 'done') finishInline(frame, deps, sink)
  else failInline(frame.code, frame.message, sink)
}

/** 内联对话状态机：载入历史、接流式帧、发送与取消。 */
function useInline(deps: InlineChatDeps, controlled: InlineSessionView | null) {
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

  // 组件卸载（收起对话）时中止在途流，避免 setState 落在已卸载的树上。
  React.useEffect(() => () => runner.abort(), [])

  React.useEffect(() => {
    if (controlled !== null) {
      runner.abort()
      setConversationId(controlled.id)
      setTurns(controlled.turns)
      writeLive(IDLE_LIVE)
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
        ? deps.chat.createConversation(deps.workspace)
        : deps.chat.loadHistory(remembered).catch(() => {
          // 宿主上已删除的历史：清掉记录，给这个工位重新开一条，不能落回首页会话。
          rememberConversation(key, '')
          return deps.chat.createConversation(deps.workspace)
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
    live: () => liveRef.current,
    writeLive,
    fail: message => setFailure(message),
    refresh: () => {
      const seq = seqRef.current
      void deps.chat.loadHistory(idRef.current === '' ? undefined : idRef.current).then(view => {
        // 回读期间用户又发了一条：以新回合为准，丢弃旧快照。
        if (seqRef.current !== seq) return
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

  /** 用户停止：先本地中止，再把已生成的部分固化成「已停止」回合。 */
  const stop = (): void => {
    runner.stop(conversationId)
    const partial = liveTurnOf(liveRef.current, 'interrupted')
    if (partial !== null) setTurns(previous => appendTurn(previous, partial))
    writeLive(IDLE_LIVE)
  }

  /**
   * 发送：默认发草稿；传入文本时发该文本并保留草稿。
   *
   * 后者给批注/示例卡这类"外部写入"用，不能把用户正在打的草稿清掉。
   */
  const send = (text?: string): void => {
    const message = (text === undefined ? draftRef.current : text).trim()
    if (message === '') return
    seqRef.current += 1
    const started = runner.start({
      message,
      conversationId,
      onFrame: frame => applyInline(frame, deps, sink),
      onFail: message2 => {
        const partial = liveTurnOf(liveRef.current, 'error')
        if (partial !== null) setTurns(previous => appendTurn(previous, partial))
        writeLive(IDLE_LIVE)
        setFailure(message2)
      },
      onStart: () => {
        setFailure('')
        writeLive(startLive(Date.now()))
        sink.append(pendingTurn('user', message))
        if (text === undefined) writeDraft('')
      },
    })
    if (!started) setFailure(deps.t('chat.live.busy'))
  }

  return { conversationId, turns, live, hint, busy: runner.busy, failure, send, stop, setFailure, draft, writeDraft }
}

/**
 * 创建内联对话组件。
 *
 * @param deps - React、翻译、对话客户端与回复回调。
 */
export function createInlineChat(deps: InlineChatDeps): unknown {
  const ActivityGroup = createActivityGroup(deps)
  const QuestionCard = deps.questions === undefined ? null : createQuestionCard(deps)
  return function InlineChat(props: { session?: InlineSessionView | null; onBusy?: (busy: boolean) => void; onReady?: (api: InlineApi) => void } = {}): unknown {
    const React = deps.React
    const state = useInline(deps, props.session ?? null)
    const [questions, setQuestions] = React.useState<PendingQuestionView[]>([])
    const [questionError, setQuestionError] = React.useState('')
    // 外层工位据此在生成中锁住工作区切换，避免旧流写进新会话。
    React.useEffect(() => {
      props.onBusy?.(state.busy)
    }, [state.busy])
    // 批注面板拿发送面：切会话时一并更新，避免把条件批注发进旧会话。
    React.useEffect(() => {
      props.onReady?.({ conversationId: state.conversationId, busy: state.busy, send: state.send })
    }, [state.conversationId, state.busy])
    // 关闭对话会卸载本组件；不把 busy 留成 true，否则工作区会被永久锁住。
    React.useEffect(() => () => {
      props.onBusy?.(false)
    }, [])
    const [dragActive, setDragActive] = React.useState(false)
    const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
    const boxRef = React.useRef<unknown>(null)
    const inputRef = React.useRef<unknown>(null)
    const threadRef = React.useRef<unknown>(null)
    /** 是否仍跟随底部：初始为 true，打开历史会话时先落到底部。 */
    const stickRef = React.useRef(true)
    const caretRef = React.useRef<number | null>(null)

    // 主动提问用拉取而不是第二条 SSE：会话 id 在历史加载后就已确定，轮询成本低且可重连。
    React.useEffect(() => {
      setQuestions([])
      setQuestionError('')
      const client = deps.questions
      if (client === undefined || state.conversationId === '') return undefined
      let alive = true
      const read = (): void => {
        void client.pending(state.conversationId).then(list => {
          if (!alive) return
          setQuestions(list)
          if (list.length > 0) setQuestionError('')
        }).catch(() => {
          // 提问通道暂时不可用不打断对话；下一次轮询继续尝试。
        })
      }
      read()
      const timer = setInterval(read, 1_200)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [deps.questions, state.conversationId])

    const answerQuestion = (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean): void => {
      if (deps.questions === undefined) return
      void deps.questions.respond(batch.conversationId, batch.rpcId, answers, cancelled).then(accepted => {
        if (!accepted) {
          setQuestionError(deps.t('chat.question.rejected'))
          return
        }
        setQuestions(previous => previous.filter(item => item.rpcId !== batch.rpcId))
      }).catch(reason => {
        setQuestionError(reason instanceof Error ? reason.message : String(reason))
      })
    }

    /** 工位的真实滚动条在消息流祖先上；连补两帧，避免历史撑高时停在半途。 */
    const stickBottom = (force: boolean): void => {
      const settle = (): void => {
        const node = scrollNodeOf(threadRef.current)
        if (node !== null && (force || stickRef.current)) node.scrollTop = bottomOf(node.scrollHeight)
      }
      settle()
      if (typeof requestAnimationFrame !== 'function') return
      requestAnimationFrame(() => requestAnimationFrame(settle))
    }

    React.useEffect(() => {
      stickRef.current = true
      stickBottom(true)
    }, [state.conversationId])

    React.useEffect(() => {
      if (!stickRef.current) return
      stickBottom(false)
    }, [state.turns.length, state.live.text, state.live.rows.length])

    // 真正的滚动条可能在消息流的祖先上（工位页面整体滚动），不能只听 .dsdc-thread。
    React.useEffect(() => {
      const node = scrollNodeOf(threadRef.current)
      if (node?.addEventListener === undefined) return undefined
      const onScroll = (): void => {
        stickRef.current = isNearBottom(node.scrollTop, node.scrollHeight, node.clientHeight)
      }
      node.addEventListener('scroll', onScroll)
      return () => {
        node.removeEventListener?.('scroll', onScroll)
      }
    }, [state.conversationId, state.turns.length])

    // Markdown/图片晚一帧撑高消息流时，scrollHeight 还会变；贴底状态下补滚。
    React.useEffect(() => {
      const thread = threadRef.current as Element | null
      if (thread === null || typeof ResizeObserver !== 'function') return undefined
      const observer = new ResizeObserver(() => {
        if (!stickRef.current) return
        const node = scrollNodeOf(threadRef.current)
        if (node !== null) node.scrollTop = bottomOf(node.scrollHeight)
      })
      observer.observe(thread)
      return () => observer.disconnect()
    }, [state.conversationId, state.turns.length])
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
    const questionCard = QuestionCard === null || questions.length === 0
      ? null
      : React.createElement(QuestionCard, {
        batch: questions[0],
        onAnswer: (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean) => answerQuestion(batch, answers, cancelled),
      })
    const questionNav = questionNavElement({
      React,
      t: deps.t,
      turns: state.turns,
      scrollRef: threadRef,
      layout: 'inline',
    })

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
      questionNav,
      state.turns.length === 0 && state.live.startedAt === 0 && state.live.text === ''
        ? null
        : React.createElement('div', {
          className: 'dsdc-thread',
          ref: threadRef,
        }, ...renderInlineRows(deps, ActivityGroup, state.turns, state.live, state.hint)),
      state.failure === '' ? null : React.createElement('p', { className: 'dsdc-error' }, state.failure),
      questionError === '' ? null : React.createElement('p', { className: 'dsdc-error' }, questionError),
      questionCard,
      renderInlineComposer(deps, {
        draft: state.draft,
        busy: state.busy,
        writeDraft: state.writeDraft,
        send: () => {
          stickRef.current = true
          state.send()
        },
        stop: state.stop,
        picker,
        skills: skillRows,
        inputRef,
        boxRef,
        dragActive,
        leading,
      }),
    )
  }
}
