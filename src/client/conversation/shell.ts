/**
 * 对话首页：欢迎态（Hero + 输入器居中）与对话态（过程链 + 输入器沉底）。
 *
 * 分层：
 * 1. `useDialogue` 管协议与状态（历史、流、统计、问题轮询、附件）；
 * 2. `render*` 是纯渲染（欢迎态、正文、过程链、输入器、作品面板）；
 * 3. 外层组件只做装配与事件绑定。
 *
 * 设计约束：
 * - 只在 `chat` 页签、且没有回合时进入欢迎态；首句发出立即切对话态；
 * - 过程链默认"运行中展开、结束后收起"，不把思考当正文；
 * - 附件在多轮之间保留，每轮都以 `@path` 形式带给 Agent。
 */

import type {
  ActivityView,
  DialogueView,
  PendingQuestionView,
  QuestionItemView,
  RunEventView,
  StatsView,
  StreamFrame,
  TurnView,
} from '../../shared/chat-view.js'
import { appendTurn } from './sse.js'
import type { ChatClient } from './chat-client.js'
import { useSendRunner } from './send-loop.js'
import {
  applyActivity,
  countKinds,
  oneLine,
  settleActivity,
  thinkingHead,
  thinkingTail,
  toolLabel,
  toolSummary,
  turnActivity,
} from './activity.js'
import { parseInline, parseMarkdown } from './markdown.js'
import { buildAnswers, isComplete, type QuestionAnswer } from './questions.js'
import type { DirEntryView, FilesClient } from './files.js'
import { readFileAsBase64, MAX_DROP_FILE_BYTES } from './files.js'
import type { WorksClient, WorkSummary } from './works.js'
import type { QuestionsClient } from './questions.js'
import type { ModelView, ProviderView } from './models.js'
import { findModel } from './models.js'
import type { SkillRow } from './skills.js'
import type { SubagentList, SubagentRow } from './subagents.js'
import { readPrefs, writePrefs } from '../design-prefs.js'
import type { ReactApi, Translate } from '../types.js'

/** 三个页签。 */
type ShellTab = 'chat' | 'trace' | 'stats'

/** 一份附件（已落盘的绝对路径）。 */
interface Attachment {
  path: string
  name: string
  bytes: number
}

/** 输入器下方的选择浮层。 */
interface PickerState {
  mode: 'mention' | 'slash'
  root: string
  entries: DirEntryView[]
  loading: boolean
}

export interface ConversationShellDeps {
  React: ReactApi
  t: Translate
  chat: ChatClient
  /** 文件引用与拖放；缺省时按钮禁用，不假装可用。 */
  files?: FilesClient
  /** `ask_user_question` 轮询；缺省时不显示选择卡。 */
  questions?: QuestionsClient
  /** 作品列表；缺省时右侧面板只显示占位。 */
  works?: WorksClient
  /** 模型与思考档目录；缺省时只显示"默认模型"。 */
  models?: () => Promise<ProviderView[]>
  /** 技能清单（`/` 菜单）；缺省时只列固定命令。 */
  skills?: () => Promise<SkillRow[]>
  /** 子代理列表与取消；缺省时统计页显示"未启用"。 */
  subagents?: (conversationId: string) => Promise<SubagentList>
  cancelSubagent?: (sessionId: string) => Promise<boolean>
  /** 打开作品库（整页面板注入）。 */
  openWorks?: () => void
}

const EMPTY: DialogueView = { conversationId: '', title: '', turns: [] }

/** `/` 命令：只放设计域动作，不搬 REA 的分析语汇。 */
const SLASH_ITEMS: ReadonlyArray<{ label: string; text: string }> = [
  { label: '文件', text: '@' },
  { label: '目标', text: '目标：' },
  { label: '计划', text: '先给计划，不要落盘：' },
  { label: '演示文稿', text: '/dsh-ppt ' },
  { label: '网页', text: '/guizang-page-skill ' },
  { label: '图文卡片', text: '/guizang-social-card-skill ' },
  { label: '文案', text: '/humanizer-zh ' },
]

function clockOf(at: number): string {
  if (at <= 0) return ''
  const date = new Date(at)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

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

/** 路径含空格或引号时用 `@"..."`，与宿主解析规则一致。 */
function mentionToken(path: string): string {
  return /[\s"]/u.test(path) ? `@"${path.replace(/"/g, '\\"')}"` : `@${path}`
}

/** 用户消息 + 附件 token；附件为空的回合不额外加空行。 */
function composeMessage(text: string, attachments: Attachment[]): string {
  const tokens = attachments.map(item => mentionToken(item.path))
  return tokens.length === 0 ? text : `${tokens.join(' ')}${text === '' ? '' : `\n${text}`}`
}

function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`
  return String(value)
}

function cachePercent(stats: StatsView): number {
  const total = stats.inputTokens + stats.cacheReadTokens
  return total === 0 ? 0 : Math.round((stats.cacheReadTokens / total) * 100)
}

/** 底部运行摘要：与宿主 `stats` 同源，不估算。 */
function statsLine(t: Translate, stats: StatsView | null): string {
  if (stats === null) return t('chat.run.empty')
  const total = stats.inputTokens + stats.cacheReadTokens + stats.outputTokens
  return `${stats.turns} ${t('chat.run.turns')} · ${stats.steps} ${t('chat.run.steps')} · `
    + `${stats.tokensPerSecond.toFixed(0)} tok/s · ${formatTokens(total)} tok · `
    + `${t('chat.run.cache')} ${cachePercent(stats)}%`
    + (stats.contextPercent === null ? '' : ` · ${stats.contextPercent}%`)
}

function formatElapsed(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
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

/** 对话状态机。 */
function useDialogue(deps: ConversationShellDeps) {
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
  const runner = useSendRunner(React, deps.chat)

  React.useEffect(() => {
    let alive = true
    void deps.chat.loadHistory().then(view => {
      if (!alive) return
      setDialogue(view)
      if (view.turns.length > 0) setPhase('chat')
    }).catch(() => {
      if (alive) setDialogue(EMPTY)
    })
    return () => {
      alive = false
    }
  }, [])

  // 问题轮询：只在对话态或正在跑回合时开启，避免空转。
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

  const send = (): void => {
    const message = composeMessage(draft.trim(), attachments)
    if (message.trim() === '') return
    runner.start({
      message,
      conversationId: dialogue.conversationId,
      onFrame: frame => applyFrame(frame, sink),
      onFail: text => setFailure({ code: 'STREAM', message: text }),
      onStart: () => {
        setFailure(null)
        setStreaming('')
        setEvents([])
        setLiveActivity([])
        setPhase('chat')
        // 用户回合先在本地出现，宿主回写时用同一 id 去重。
        sink.setDialogue(previous => ({ ...previous, turns: appendTurn(previous.turns, localTurn('user', message)) }))
        setDraft('')
        // 附件已经拼进这一轮消息；不清空会让下一轮重复带上同一批文件。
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
      // 答案由宿主的工具结果承载，不在本地再补一条用户回合，避免重复计轮。
    })
  }

  /** 点作品即开对话：把作品标识写进草稿，用户可继续补指令。 */
  const startFromWork = (work: WorkSummary): void => {
    setDraft(`接着改作品「${work.title}」（projectId: ${work.id}）：`)
    setPhase('chat')
  }

  return {
    dialogue,
    draft,
    setDraft,
    streaming,
    liveActivity,
    busy: runner.busy,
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
    startFromWork,
    send,
    stop,
  }
}

function renderInline(React: ReactApi, text: string): unknown[] {
  return parseInline(text).map((token, index) => {
    switch (token.type) {
      case 'strong':
        return React.createElement('strong', { key: index }, token.text)
      case 'em':
        return React.createElement('em', { key: index }, token.text)
      case 'code':
        return React.createElement('code', { key: index, className: 'dsdc-md-code' }, token.text)
      case 'link':
        return React.createElement('a', { key: index, href: token.href, target: '_blank', rel: 'noreferrer noopener' }, token.text)
      default:
        return token.text
    }
  })
}

/** 助手正文：块级 Markdown，不注入 HTML。 */
function renderMarkdown(React: ReactApi, text: string): unknown {
  if (text === '') return null
  return React.createElement(
    'div',
    { className: 'dsdc-md' },
    ...parseMarkdown(text).map((block, index) => {
      const key = `md-${index}`
      switch (block.kind) {
        case 'heading':
          return React.createElement(`h${Math.min(block.level + 1, 4)}`, { key, className: 'dsdc-md-h' }, ...renderInline(React, block.text))
        case 'list':
          return React.createElement(
            block.ordered ? 'ol' : 'ul',
            { key, className: 'dsdc-md-list' },
            ...block.items.map((item, itemIndex) => React.createElement('li', { key: itemIndex }, ...renderInline(React, item))),
          )
        case 'quote':
          return React.createElement('blockquote', { key, className: 'dsdc-md-quote' }, ...renderInline(React, block.text))
        case 'code':
          return React.createElement('pre', { key, className: 'dsdc-md-pre' }, React.createElement('code', null, block.text))
        case 'rule':
          return React.createElement('hr', { key, className: 'dsdc-md-rule' })
        default:
          return React.createElement('p', { key, className: 'dsdc-md-p' }, ...renderInline(React, block.text))
      }
    }),
  )
}

// ---------------------------------------------------------------------------
// 过程链
// ---------------------------------------------------------------------------

function activityHint(t: Translate, items: ActivityView[], elapsedMs: number | null): string {
  const counts = countKinds(items)
  const parts = [`${items.length} ${t('chat.activity.rows')}`]
  if (counts.thinking > 0) parts.push(`${t('chat.activity.thinking')} ${counts.thinking}`)
  if (counts.tool > 0) parts.push(`${t('chat.activity.tools')} ${counts.tool}`)
  if (elapsedMs !== null) parts.push(formatElapsed(elapsedMs))
  return parts.join(' · ')
}

function renderActivityRow(
  deps: ConversationShellDeps,
  item: ActivityView,
  running: boolean,
): unknown {
  const React = deps.React
  const summary = item.kind === 'thinking'
    ? (running || item.state === 'running' ? thinkingTail(item.text) : thinkingHead(item.text))
    : oneLine(item.text, 200)
  const expandable = item.kind === 'thinking'
    ? item.text !== ''
    : (item.detail !== undefined && item.detail !== '') || (item.output !== undefined && item.output !== '')
  const body = item.kind === 'thinking'
    ? [React.createElement('pre', { key: 'thought', className: 'dsdc-chain-body' }, item.text)]
    : [
        ...(item.detail === undefined || item.detail === ''
          ? []
          : [
              React.createElement('div', { key: 'in-label', className: 'dsdc-chain-section' }, deps.t('chat.activity.input')),
              React.createElement('pre', { key: 'in', className: 'dsdc-chain-body' }, item.detail),
            ]),
        ...(item.output === undefined || item.output === ''
          ? []
          : [
              React.createElement('div', { key: 'out-label', className: 'dsdc-chain-section' }, deps.t('chat.activity.output')),
              React.createElement('pre', {
                key: 'out',
                className: 'dsdc-chain-body',
                'data-error': item.state === 'failed' || undefined,
              }, item.output),
            ]),
      ]
  const label = item.kind === 'context'
    ? deps.t('chat.activity.context')
    : item.kind === 'thinking'
      ? deps.t('chat.activity.thinking')
      : toolLabel(item.name ?? item.label)
  // 明细用原生 <details>：无需状态即可展开/收起，行数变化也不会打乱 hook 顺序。
  return React.createElement(
    'details',
    { className: 'dsdc-chain-row', 'data-kind': item.kind, 'data-state': item.state, key: item.id },
    React.createElement(
      'summary',
      { className: 'dsdc-chain-head', title: item.name ?? summary },
      React.createElement('span', { className: 'dsdc-chain-chevron' }),
      React.createElement('span', { className: 'dsdc-chain-dot', 'aria-hidden': true }),
      React.createElement('span', { className: 'dsdc-chain-label' }, label),
      React.createElement('span', { className: 'dsdc-chain-text' }, summary),
    ),
    expandable ? React.createElement('div', { className: 'dsdc-chain-detail' }, ...body) : null,
  )
}

function createActivityGroup(deps: ConversationShellDeps): unknown {
  const React = deps.React
  return function ActivityGroup(props: {
    items: ActivityView[]
    running: boolean
    elapsedMs: number | null
  }): unknown {
    const [open, setOpen] = React.useState(props.running)
    const wasRunning = React.useRef(props.running)
    React.useEffect(() => {
      if (props.running) setOpen(true)
      else if (wasRunning.current) setOpen(false)
      wasRunning.current = props.running
    }, [props.running])
    if (props.items.length === 0) return null
    return React.createElement(
      'div',
      { className: 'dsdc-chain', 'data-running': String(props.running) },
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'dsdc-chain-group',
          'aria-expanded': String(open),
          onClick: () => setOpen(!open),
        },
        React.createElement('span', { className: 'dsdc-chain-chevron' }, open ? '▾' : '▸'),
        React.createElement('span', { className: 'dsdc-chain-title' }, deps.t(props.running ? 'chat.activity.title.run' : 'chat.activity.title.end')),
        React.createElement('span', { className: 'dsdc-chain-hint' }, activityHint(deps.t, props.items, props.elapsedMs)),
      ),
      open
        ? React.createElement('div', { className: 'dsdc-chain-rows' }, ...props.items.map(item => renderActivityRow(deps, item, props.running)))
        : null,
    )
  }
}

function renderTurn(deps: ConversationShellDeps, group: unknown, turn: TurnView): unknown {
  const React = deps.React
  const isUser = turn.role === 'user'
  const items = isUser ? [] : turnActivity(turn)
  const running = !isUser && items.some(item => item.state === 'running')
  const elapsed = turn.stats === null ? null : turn.stats.durationMs
  return React.createElement(
    'div',
    { className: 'dsdc-turn', key: turn.id, 'data-role': turn.role },
    React.createElement(
      'div',
      { className: 'dsdc-turn-head' },
      React.createElement('span', { className: 'dsdc-turn-who' }, isUser ? deps.t('chat.role.user') : deps.t('chat.role.assistant')),
      turn.model === null ? null : React.createElement('span', { className: 'dsdc-turn-model' }, turn.model),
      React.createElement('span', { className: 'dsdc-turn-time' }, clockOf(turn.at)),
      turn.state === 'interrupted' ? React.createElement('span', { className: 'dsdc-turn-flag' }, deps.t('chat.turn.stopped')) : null,
      turn.state === 'error' ? React.createElement('span', { className: 'dsdc-turn-flag', 'data-error': 'true' }, deps.t('chat.turn.failed')) : null,
    ),
    items.length === 0 ? null : React.createElement(group, { items, running, elapsedMs: elapsed }),
    React.createElement(
      'div',
      { className: 'dsdc-turn-body', 'data-user': String(isUser) },
      isUser ? turn.text : renderMarkdown(React, turn.text),
    ),
    !isUser && turn.state === 'ok' && elapsed !== null && items.length > 0
      ? React.createElement('div', { className: 'dsdc-turn-foot' }, deps.t('chat.turn.finished', { duration: formatElapsed(elapsed) }))
      : null,
  )
}

// ---------------------------------------------------------------------------
// 选择卡（ask_user_question）
// ---------------------------------------------------------------------------

function createQuestionCard(deps: ConversationShellDeps): unknown {
  const React = deps.React
  return function QuestionCard(props: {
    batch: PendingQuestionView
    onAnswer: (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean) => void
  }): unknown {
  const batch = props.batch
  const onAnswer = props.onAnswer
  const [picked, setPicked] = React.useState<Record<string, string[]>>({})
  const [customs, setCustoms] = React.useState<Record<string, string>>({})
  const first = batch.questions[0]
  const toggle = (question: QuestionItemView, label: string): void => {
    setPicked(previous => {
      const current = previous[question.id] ?? []
      const next = question.multiSelect
        ? (current.includes(label) ? current.filter(item => item !== label) : [...current, label])
        : [label]
      return { ...previous, [question.id]: next }
    })
  }
  const complete = isComplete(batch.questions, picked, customs)
  return React.createElement(
    'div',
    { className: 'dsdc-q', role: 'group', 'aria-label': first?.question ?? deps.t('chat.question.title') },
    React.createElement('div', { className: 'dsdc-q-head' }, first?.header ?? deps.t('chat.question.title')),
    ...batch.questions.map(question => React.createElement(
      'div',
      { className: 'dsdc-q-item', key: question.id },
      React.createElement('p', { className: 'dsdc-q-text' }, question.question),
      question.detail === null ? null : React.createElement('p', { className: 'dsdc-q-detail' }, question.detail),
      ...question.options.map(option => React.createElement(
        'button',
        {
          key: option.label,
          type: 'button',
          className: 'dsdc-q-option',
          'data-active': String((picked[question.id] ?? []).includes(option.label)),
          onClick: () => toggle(question, option.label),
        },
        React.createElement('span', { className: 'dsdc-q-mark', 'aria-hidden': true }),
        React.createElement('span', { className: 'dsdc-q-label' }, option.label),
        option.description === null ? null : React.createElement('span', { className: 'dsdc-q-desc' }, option.description),
      )),
      React.createElement('input', {
        className: 'dsdc-q-custom',
        placeholder: deps.t('chat.question.custom'),
        value: customs[question.id] ?? '',
        'aria-label': deps.t('chat.question.custom'),
        onChange: (event: unknown) => setCustoms(previous => ({ ...previous, [question.id]: (event as { target: { value: string } }).target.value })),
      }),
    )),
    React.createElement(
      'div',
      { className: 'dsdc-q-actions' },
      React.createElement('button', { type: 'button', className: 'dsdc-btn', onClick: () => onAnswer(batch, [], true) }, deps.t('chat.question.cancel')),
      React.createElement(
        'button',
        {
          type: 'button',
          className: 'dsdc-btn',
          'data-primary': 'true',
          disabled: !complete,
          onClick: () => onAnswer(batch, buildAnswers(batch.questions, picked, customs)),
        },
        deps.t('chat.question.confirm'),
      ),
    ),
  )
  }
}

// ---------------------------------------------------------------------------
// 输入器
// ---------------------------------------------------------------------------

interface ComposerDeps {
  deps: ConversationShellDeps
  state: ReturnType<typeof useDialogue>
  picker: PickerState | null
  setPicker: (next: PickerState | null) => void
  dragActive: boolean
  /** 选择卡组件（由工厂创建一次，避免每次渲染重挂）。 */
  card: unknown
  /** `/` 菜单里的技能清单。 */
  skills: SkillRow[]
  /** 模型/思考档菜单状态。 */
  modelMenu: boolean
  catalog: ProviderView[] | null
  route: { provider: string; model: string } | null
  effort: string | null
  onToggleModel: () => void
  onPickModel: (provider: ProviderView, model: ModelView) => void
  onPickEffort: (effort: string | null) => void
  onOpenMention: () => void
  onOpenSlash: () => void
  onImport: (files: FileList | File[]) => void
}

function renderPicker(props: ComposerDeps): unknown {
  const { deps, picker, setPicker } = props
  const React = deps.React
  if (picker === null) return null
  if (picker.mode === 'slash') {
    return React.createElement(
      'div',
      { className: 'dsdc-picker' },
      ...SLASH_ITEMS.map(item => React.createElement(
        'button',
        {
          key: item.label,
          type: 'button',
          className: 'dsdc-picker-item',
          onClick: () => {
            props.state.setDraft(`${props.state.draft}${item.text}`)
            setPicker(null)
          },
        },
        React.createElement('span', { className: 'dsdc-picker-name' }, `/${item.label}`),
        React.createElement('span', { className: 'dsdc-picker-hint' }, item.text === '@' ? deps.t('chat.picker.file') : item.text),
      )),
      ...props.skills.map(skill => React.createElement(
        'button',
        {
          key: `skill-${skill.name}`,
          type: 'button',
          className: 'dsdc-picker-item',
          onClick: () => {
            props.state.setDraft(`${props.state.draft}/${skill.name} `)
            setPicker(null)
          },
        },
        React.createElement('span', { className: 'dsdc-picker-name' }, `/${skill.name}`),
        React.createElement('span', { className: 'dsdc-picker-hint' }, skill.label === skill.name ? '' : skill.label),
      )),
    )
  }
  const rows = picker.entries.slice(0, 16)
  return React.createElement(
    'div',
    { className: 'dsdc-picker' },
    React.createElement('div', { className: 'dsdc-picker-head' }, oneLine(picker.root, 60)),
    picker.loading
      ? React.createElement('p', { className: 'dsdc-picker-empty' }, deps.t('chat.picker.loading'))
      : rows.length === 0
        ? React.createElement('p', { className: 'dsdc-picker-empty' }, deps.t('chat.picker.empty'))
        : React.createElement('div', { className: 'dsdc-picker-list' }, ...rows.map(entry => React.createElement(
            'button',
            {
              key: entry.path,
              type: 'button',
              className: 'dsdc-picker-item',
              onClick: () => {
                if (!entry.isDirectory) {
                  props.state.setDraft(`${props.state.draft}${mentionToken(entry.path)} `)
                  setPicker(null)
                  return
                }
                void (async () => {
                  if (deps.files === undefined) return
                  const view = await deps.files.list(entry.path).catch(() => null)
                  if (view !== null) setPicker({ ...picker, root: view.dir, entries: view.entries, loading: false })
                })()
              },
            },
            React.createElement('span', { className: 'dsdc-picker-name' }, entry.isDirectory ? `📁 ${entry.name}` : entry.name),
            entry.isDirectory ? React.createElement('span', { className: 'dsdc-picker-hint' }, '›') : null,
          ))),
    React.createElement('button', {
      type: 'button',
      className: 'dsdc-picker-more',
      onClick: () => {
        const dir = picker.root
        const up = dir.replace(/[\\/][^\\/]*$/, '')
        if (up === '' || up === dir) return
        void (async () => {
          if (deps.files === undefined) return
          const view = await deps.files.list(up).catch(() => null)
          if (view !== null) setPicker({ ...picker, root: view.dir, entries: view.entries, loading: false })
        })()
      },
    }, deps.t('chat.picker.up')),
  )
}

function renderModelMenu(props: ComposerDeps): unknown {
  const { deps, catalog, modelMenu, route, effort } = props
  const React = deps.React
  if (!modelMenu) return null
  const current = catalog === null ? null : findModel(catalog, route)
  return React.createElement(
    'div',
    { className: 'dsdc-picker dsdc-model-menu' },
    React.createElement('div', { className: 'dsdc-picker-head' }, deps.t('chat.model.menu')),
    catalog === null
      ? React.createElement('p', { className: 'dsdc-picker-empty' }, deps.t('chat.picker.loading'))
      : React.createElement('div', { className: 'dsdc-picker-list' },
        ...catalog.flatMap(provider => provider.models.map(model => React.createElement(
          'button',
          {
            key: `${provider.id}/${model.id}`,
            type: 'button',
            className: 'dsdc-picker-item',
            'data-active': String(route !== null && route.provider === provider.id && route.model === model.id),
            onClick: () => props.onPickModel(provider, model),
          },
          React.createElement('span', { className: 'dsdc-picker-name' }, model.name),
          React.createElement('span', { className: 'dsdc-picker-hint' }, provider.name),
        )))),
    current === null || current.efforts.length === 0
      ? null
      : React.createElement(
          'div',
          { className: 'dsdc-efforts' },
          React.createElement('div', { className: 'dsdc-chain-section' }, deps.t('chat.model.effort')),
          ...current.efforts.map(level => React.createElement(
            'button',
            {
              key: level.id,
              type: 'button',
              className: 'dsdc-example',
              'data-active': String((effort ?? current.defaultEffort) === level.id),
              title: level.description ?? undefined,
              onClick: () => props.onPickEffort(level.id),
            },
            level.name,
          )),
        ),
  )
}

function renderComposer(props: ComposerDeps): unknown {
  const { deps, state, dragActive } = props
  const React = deps.React
  const failures = state.failure
  const questions = renderQuestionBlock(props)
  const current = props.catalog === null ? null : findModel(props.catalog, props.route)
  const effortId = props.effort ?? current?.defaultEffort ?? null
  const effort = effortId === null ? null : current?.efforts.find(level => level.id === effortId) ?? null
  const modelLabel = current === null
    ? deps.t('chat.model.default')
    : `${current.name}${effort === null ? '' : ` · ${effort.name}`}`
  return React.createElement(
    'div',
    { className: 'dsdc-composer' },
    questions,
    failures === null ? null : React.createElement('p', { className: 'dsdc-error' }, `${failures.code}: ${failures.message}`),
    React.createElement(
      'div',
      { className: 'dsdc-box', 'data-drag': String(dragActive) },
      dragActive ? React.createElement('div', { className: 'dsdc-drop' }, deps.t('chat.drop.hint')) : null,
      state.attachments.length === 0 ? null : React.createElement(
        'div',
        { className: 'dsdc-files' },
        ...state.attachments.map(item => React.createElement(
          'span',
          { className: 'dsdc-file-chip', key: item.path, title: item.path },
          React.createElement('span', { className: 'dsdc-file-name' }, `📄 ${item.name}`),
          React.createElement('button', {
            type: 'button',
            className: 'dsdc-file-remove',
            'aria-label': `${deps.t('chat.attach.remove')}: ${item.name}`,
            onClick: () => state.removeAttachment(item.path),
          }, '×'),
        )),
      ),
      React.createElement('textarea', {
        className: 'dsdc-input',
        rows: 1,
        value: state.draft,
        placeholder: deps.t('chat.placeholder'),
        'aria-label': deps.t('chat.placeholder'),
        onKeyDown: (event: unknown) => {
          const key = event as { key?: string; shiftKey?: boolean; preventDefault?: () => void }
          if (key.key !== 'Enter' || key.shiftKey === true) return
          key.preventDefault?.()
          state.send()
        },
        onChange: (event: unknown) => state.setDraft((event as { target: { value: string } }).target.value),
      }),
      React.createElement(
        'div',
        { className: 'dsdc-tools' },
        React.createElement('label', { className: 'dsdc-tool', title: deps.t('chat.attach.title') },
          deps.t('chat.attach.label'),
          React.createElement('input', {
            type: 'file',
            multiple: true,
            style: { display: 'none' },
            'aria-label': deps.t('chat.attach.title'),
            onChange: (event: unknown) => {
              const input = event as { target: { files: FileList | null; value: string } }
              if (input.target.files !== null) props.onImport(input.target.files)
              input.target.value = ''
            },
          }),
        ),
        React.createElement('button', { type: 'button', className: 'dsdc-tool', onClick: props.onOpenMention }, deps.t('chat.tool.mention')),
        React.createElement('button', { type: 'button', className: 'dsdc-tool', onClick: props.onOpenSlash }, deps.t('chat.tool.slash')),
        React.createElement('button', {
          type: 'button',
          className: 'dsdc-model',
          'data-active': String(props.modelMenu),
          'aria-expanded': String(props.modelMenu),
          onClick: props.onToggleModel,
        }, modelLabel),
        React.createElement('button', {
          type: 'button',
          className: 'dsdc-send',
          'data-primary': 'true',
          disabled: state.busy ? false : state.draft.trim() === '',
          onClick: state.busy ? state.stop : state.send,
          'aria-label': deps.t(state.busy ? 'chat.stop' : 'chat.send'),
        }, deps.t(state.busy ? 'chat.stop' : 'chat.send')),
      ),
    ),
    renderModelMenu(props),
    renderPicker(props),
    React.createElement('div', { className: 'dsdc-foot' },
      React.createElement('span', { className: 'dsdc-stats-line' }, statsLine(deps.t, state.stats)),
      React.createElement('span', { className: 'dsdc-hint' }, deps.t('chat.hint')),
    ),
  )
}

function renderQuestionBlock(props: ComposerDeps): unknown {
  const { deps, state, card } = props
  if (state.pendingQuestions.length === 0) return null
  const batch = state.pendingQuestions[0]
  if (batch === undefined) return null
  return deps.React.createElement(card, { batch, onAnswer: state.answerQuestions })
}

// ---------------------------------------------------------------------------
// 整页
// ---------------------------------------------------------------------------

function renderStats(
  deps: ConversationShellDeps,
  stats: StatsView | null,
  turns: number,
  subagents: SubagentList | null,
  onCancelSubagent: (id: string) => void,
): unknown {
  const React = deps.React
  const rows: Array<[string, string]> = stats === null
    ? [[deps.t('chat.stat.turns'), String(turns)]]
    : [
        [deps.t('chat.stat.turns'), String(stats.turns)],
        [deps.t('chat.stat.steps'), String(stats.steps)],
        [deps.t('chat.stat.tools'), String(stats.toolCalls)],
        [deps.t('chat.stat.input'), String(stats.inputTokens)],
        [deps.t('chat.stat.output'), String(stats.outputTokens)],
        [deps.t('chat.stat.cache'), String(stats.cacheReadTokens)],
        [deps.t('chat.stat.context'), stats.contextPercent === null ? '—' : `${stats.contextPercent}%`],
        [deps.t('chat.stat.speed'), `${stats.tokensPerSecond.toFixed(1)} tok/s`],
        [deps.t('chat.stat.duration'), `${(stats.durationMs / 1000).toFixed(1)}s`],
      ]
  return React.createElement(
    'div',
    { className: 'dsdc-stats-wrap' },
    React.createElement(
      'div',
      { className: 'dsdc-stats' },
      ...rows.map(([label, value]) => React.createElement(
        'div',
        { className: 'dsdc-stat-row', key: label },
        React.createElement('span', { className: 'dsdc-stat-label' }, label),
        React.createElement('span', { className: 'dsdc-stat-value' }, value),
      )),
    ),
    renderSubagents(deps, subagents, onCancelSubagent),
  )
}

/** 子代理栏：支持则列树（缩进表示深度），每行可中止；不支持则显式说明。 */
function renderSubagents(
  deps: ConversationShellDeps,
  view: SubagentList | null,
  onCancel: (id: string) => void,
): unknown {
  const React = deps.React
  if (view === null) return null
  const rows: SubagentRow[] = view.rows
  return React.createElement(
    'section',
    { className: 'dsdc-subagents' },
    React.createElement('div', { className: 'dsdc-side-head' }, deps.t('chat.subagent.title')),
    !view.supported
      ? React.createElement('p', { className: 'dsdc-side-empty' }, view.reason === null
          ? deps.t('chat.subagent.off')
          : deps.t('chat.subagent.error', { reason: view.reason }))
      : rows.length === 0
        ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.subagent.empty'))
        : React.createElement(
            'div',
            { className: 'dsdc-side-list' },
            ...rows.map(row => React.createElement(
              'div',
              { key: row.id, className: 'dsdc-subagent', style: { paddingLeft: `${(row.depth - 1) * 14}px` } },
              React.createElement('span', { className: 'dsdc-subagent-name' }, row.name),
              React.createElement('span', { className: 'dsdc-subagent-state', 'data-state': row.status }, deps.t(`chat.subagent.state.${row.status}`)),
              row.status === 'running'
                ? React.createElement('button', { type: 'button', className: 'dsdc-tool', onClick: () => onCancel(row.id) }, deps.t('chat.subagent.cancel'))
                : null,
            )),
          ),
    React.createElement('p', { className: 'dsdc-hint' }, deps.t('chat.subagent.policy', { depth: String(view.maxDepth), parallel: String(view.maxParallel) })),
  )
}

function traceLabel(deps: ConversationShellDeps, event: RunEventView): { label: string; detail: string } {
  switch (event.type) {
    case 'turn':
      return { label: `${deps.t('chat.trace.turn')} ${event.turn}`, detail: event.phase }
    case 'step':
      return { label: `${deps.t('chat.trace.step')} ${event.turn}.${event.step}`, detail: event.phase }
    case 'tool':
      return { label: toolLabel(event.name), detail: event.phase === 'call' ? toolSummary(event.args) : oneLine(event.result ?? '', 200) }
    case 'context':
      return { label: deps.t('chat.trace.context'), detail: event.items.map(item => item.label).join(', ') }
    case 'thinking':
      return { label: deps.t('chat.trace.thinking'), detail: thinkingHead(event.text, 200) }
    case 'stats':
      return { label: deps.t('chat.trace.stats'), detail: `${event.stats.steps} / ${event.stats.toolCalls}` }
  }
}

function renderTrace(deps: ConversationShellDeps, events: RunEventView[]): unknown {
  const React = deps.React
  if (events.length === 0) return React.createElement('p', { className: 'dsdc-empty' }, deps.t('chat.trace.empty'))
  return React.createElement(
    'div',
    { className: 'dsdc-trace' },
    ...events.map((event, index) => {
      const parts = traceLabel(deps, event)
      return React.createElement(
        'div',
        { className: 'dsdc-trace-row', key: `trace-${index}`, 'data-type': event.type },
        React.createElement('span', { className: 'dsdc-trace-time' }, clockOf(event.at)),
        React.createElement('span', { className: 'dsdc-trace-label' }, parts.label),
        React.createElement('span', { className: 'dsdc-trace-detail' }, parts.detail),
      )
    }),
  )
}

function renderWorksPanel(
  deps: ConversationShellDeps,
  works: WorkSummary[] | null,
  onPick: (work: WorkSummary) => void,
): unknown {
  const React = deps.React
  return React.createElement(
    'aside',
    { className: 'dsdc-side' },
    React.createElement('div', { className: 'dsdc-side-head' }, deps.t('chat.side.works')),
    works === null || works.length === 0
      ? React.createElement('p', { className: 'dsdc-side-empty' }, deps.t('chat.side.works.empty'))
      : React.createElement('div', { className: 'dsdc-side-list' }, ...works.map(work => React.createElement(
          'button',
          {
            key: work.id,
            type: 'button',
            className: 'dsdc-work',
            onClick: () => onPick(work),
            title: work.title,
          },
          React.createElement('span', { className: 'dsdc-work-title' }, work.title),
          React.createElement('span', { className: 'dsdc-work-meta' }, `${work.kind} · ${work.slideCount} 页 · ${clockOf(work.updatedAt)}`),
        ))),
    deps.openWorks === undefined
      ? null
      : React.createElement('button', { type: 'button', className: 'dsdc-side-more', onClick: deps.openWorks }, deps.t('chat.side.works.open')),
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
 * @param deps - React、翻译、对话 / 文件 / 问题 / 作品客户端。
 * @returns `home` 页使用的 React 组件。
 */
export function createConversationShell(deps: ConversationShellDeps): unknown {
  // 组件只创建一次：每次渲染新建函数会让 React 认为类型变了，过程链的展开态会丢。
  const ActivityGroup = createActivityGroup(deps)
  const QuestionCard = createQuestionCard(deps)
  return function ConversationShell(): unknown {
    const React = deps.React
    const [tab, setTab] = React.useState<ShellTab>('chat')
    const [panelOpen, setPanelOpen] = React.useState(false)
    const [works, setWorks] = React.useState<WorkSummary[] | null>(null)
    const [picker, setPicker] = React.useState<PickerState | null>(null)
    const [dragActive, setDragActive] = React.useState(false)
    const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
    const [catalog, setCatalog] = React.useState<ProviderView[] | null>(null)
    const [modelMenu, setModelMenu] = React.useState(false)
    const [prefs, setPrefs] = React.useState(readPrefs())
    const [subagentView, setSubagentView] = React.useState<SubagentList | null>(null)
    const state = useDialogue(deps)
    const scrollRef = React.useRef<HTMLElement | null>(null)

    // 作品面板按需加载，失败时显示空态而不是一直转圈。
    React.useEffect(() => {
      if (!panelOpen || deps.works === undefined || works !== null) return
      let alive = true
      void deps.works.list().then(list => {
        if (alive) setWorks(list)
      }).catch(() => {
        if (alive) setWorks([])
      })
      return () => {
        alive = false
      }
    }, [panelOpen, works, deps.works])

    // 模型目录只在第一次打开菜单时拉；失败就停在"默认模型"，不反复重试。
    React.useEffect(() => {
      if (!modelMenu || catalog !== null || deps.models === undefined) return
      let alive = true
      void deps.models().then(list => {
        if (alive) setCatalog(list)
      }).catch(() => {
        if (alive) setCatalog([])
      })
      return () => {
        alive = false
      }
    }, [modelMenu, catalog, deps.models])

    // 子代理栏只在统计页轮询；切走立即停。
    React.useEffect(() => {
      const client = deps.subagents
      if (tab !== 'stats' || client === undefined) return
      let alive = true
      const tick = (): void => {
        if (!alive) return
        void client(state.dialogue.conversationId).then(view => {
          if (alive) setSubagentView(view)
        })
      }
      tick()
      const timer = setInterval(tick, 2000)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [tab, deps.subagents, state.dialogue.conversationId])

    // 消息贴底：只在用户已经在底部附近时自动滚动，避免打断向上翻阅。
    React.useEffect(() => {
      const node = scrollRef.current
      if (node === null || node === undefined) return
      const nearBottom = node.scrollHeight - node.scrollTop - node.clientHeight < 120
      if (nearBottom) node.scrollTop = node.scrollHeight
    }, [state.dialogue.turns.length, state.streaming, state.liveActivity.length])

    // 整页拖放：只处理带 Files 的拖拽；离开窗口时收起浮层。
    React.useEffect(() => {
      const win = globalThis.window
      if (typeof win?.addEventListener !== 'function') return
      let depth = 0
      const hasFiles = (event: DragEvent): boolean => Array.isArray(event.dataTransfer?.types)
        && event.dataTransfer.types.includes('Files')
      const onEnter = (event: DragEvent): void => {
        if (!hasFiles(event)) return
        depth += 1
        setDragActive(true)
      }
      const onOver = (event: DragEvent): void => {
        if (hasFiles(event)) event.preventDefault()
      }
      const onLeave = (): void => {
        depth = Math.max(0, depth - 1)
        if (depth === 0) setDragActive(false)
      }
      const onDrop = (event: DragEvent): void => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth = 0
        setDragActive(false)
        const files = event.dataTransfer?.files
        if (files !== undefined && files !== null) void importFiles(files)
      }
      win.addEventListener('dragenter', onEnter)
      win.addEventListener('dragover', onOver)
      win.addEventListener('dragleave', onLeave)
      win.addEventListener('drop', onDrop)
      return () => {
        win.removeEventListener('dragenter', onEnter)
        win.removeEventListener('dragover', onOver)
        win.removeEventListener('dragleave', onLeave)
        win.removeEventListener('drop', onDrop)
      }
    }, [deps.files])

    async function importFiles(files: FileList | File[]): Promise<void> {
      if (deps.files === undefined) return
      const list = Array.from(files)
      for (const file of list) {
        if (file.size > MAX_DROP_FILE_BYTES) continue
        try {
          const base64 = await readFileAsBase64(file)
          const saved = await deps.files.importFile(file.name, base64)
          state.addAttachment({ path: saved.path, name: saved.name, bytes: saved.bytes })
        } catch {
          // 单个失败不阻断同批：其余文件继续导入。
        }
      }
    }

    const openMention = (): void => {
      if (deps.files === undefined) return
      void (async () => {
        const roots = await deps.files!.drives().catch(() => [])
        const first = roots[0]
        if (first === undefined) {
          setPicker({ mode: 'mention', root: '', entries: [], loading: false })
          return
        }
        const view = await deps.files!.list(first.path).catch(() => null)
        setPicker({
          mode: 'mention',
          root: view?.dir ?? first.path,
          entries: view?.entries ?? [],
          loading: false,
        })
      })()
    }

    const mode = state.phase === 'welcome' && tab === 'chat' ? 'welcome' : 'chat'
    const liveRows = state.liveActivity
    const liveRunning = liveRows.some(item => item.state === 'running')
    const body = tab === 'trace' ? renderTrace(deps, state.events)
      : tab === 'stats' ? renderStats(deps, state.stats, state.dialogue.turns.length, subagentView, id => void deps.cancelSubagent?.(id))
        : null

    const openSlash = (): void => {
      setPicker({ mode: 'slash', root: '', entries: [], loading: false })
      if (deps.skills !== undefined && skillRows.length === 0) {
        void deps.skills().then(setSkillRows).catch(() => setSkillRows([]))
      }
    }

    const applyPrefs = (next: Partial<typeof prefs>): void => {
      const merged = { ...prefs, ...next }
      setPrefs(merged)
      writePrefs(merged)
    }

    const composer = tab === 'chat'
      ? renderComposer({
          deps,
          state,
          picker,
          setPicker,
          dragActive,
          card: QuestionCard,
          skills: skillRows,
          modelMenu,
          catalog,
          route: prefs.modelRoute,
          effort: prefs.reasoningEffort,
          onToggleModel: () => setModelMenu(open => !open),
          onPickModel: (provider, model) => {
            applyPrefs({ modelRoute: { provider: provider.id, model: model.id }, reasoningEffort: null })
            setModelMenu(false)
          },
          onPickEffort: effort => applyPrefs({ reasoningEffort: effort }),
          onOpenMention: openMention,
          onOpenSlash: openSlash,
          onImport: files => void importFiles(files),
        })
      : null

    return React.createElement(
      'div',
      { className: 'dsdc-root', 'data-mode': mode, 'data-panel': String(panelOpen) },
      mode === 'welcome'
        ? React.createElement(
            'div',
            { className: 'dsdc-welcome' },
            React.createElement('span', { className: 'dsdc-kicker' }, deps.t('chat.hero.kicker')),
            React.createElement('h1', { className: 'dsdc-hero-title' }, deps.t('chat.hero.title')),
            React.createElement('p', { className: 'dsdc-hero-sub' }, deps.t('chat.hero.sub')),
            composer,
            React.createElement(
              'div',
              { className: 'dsdc-examples' },
              ...['ppt', 'page', 'card', 'copy'].map(id => React.createElement(
                'button',
                {
                  key: id,
                  type: 'button',
                  className: 'dsdc-example',
                  onClick: () => state.setDraft(deps.t(`chat.example.${id}`)),
                },
                deps.t(`chat.example.${id}`),
              )),
            ),
          )
        : React.createElement(
            React.Fragment,
            null,
            React.createElement(
              'div',
              { className: 'dsdc-head' },
              React.createElement('div', { className: 'dsdc-tabs' },
                tabButton(deps, 'chat', tab, setTab),
                tabButton(deps, 'trace', tab, setTab),
                tabButton(deps, 'stats', tab, setTab)),
              deps.openWorks === undefined
                ? null
                : React.createElement('button', {
                    type: 'button',
                    className: 'dsdc-side-toggle',
                    'aria-expanded': String(panelOpen),
                    onClick: () => setPanelOpen(!panelOpen),
                  }, deps.t('chat.side.works')),
            ),
            React.createElement(
              'div',
              { className: 'dsdc-body' },
              React.createElement(
                'div',
                { className: 'dsdc-scroll', ref: scrollRef },
                tab !== 'chat' ? null : React.createElement(
                  'div',
                  { className: 'dsdc-thread' },
                  ...state.dialogue.turns.map(turn => renderTurn(deps, ActivityGroup, turn)),
                  state.streaming === '' && liveRows.length === 0
                    ? null
                    : React.createElement(
                        'div',
                        { className: 'dsdc-turn', 'data-role': 'assistant', 'data-live': 'true' },
                        React.createElement('div', { className: 'dsdc-turn-head' },
                          React.createElement('span', { className: 'dsdc-turn-who' }, deps.t('chat.role.assistant')),
                          React.createElement('span', { className: 'dsdc-turn-caret' }, '▍')),
                        liveRows.length === 0 ? null : React.createElement(ActivityGroup, { items: liveRows, running: liveRunning, elapsedMs: null }),
                        state.streaming === '' ? null : React.createElement('div', { className: 'dsdc-turn-body' }, renderMarkdown(React, state.streaming)),
                      ),
                ),
                body,
              ),
              panelOpen ? renderWorksPanel(deps, works, work => {
                state.startFromWork(work)
                setTab('chat')
                setPanelOpen(false)
              }) : null,
            ),
            composer,
          ),
    )
  }
}
