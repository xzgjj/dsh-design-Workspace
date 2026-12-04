/**
 * 工位内联对话：工位自己的输入卡与消息流，不跳首页、不复制草稿。
 *
 * 与首页共用 `composer-token` / `picker` / `sse` / `live` / `render-turn`，因此：
 * - `@` / `/` 同样由输入触发，Esc / 点外部 / 失焦 / 选中都能收起；
 * - 打开工位时载入该会话的全部历史回合（多轮可见）；
 * - 思考与工具执行与首页同一条过程链，运行期有秒表提示，不再“只剩正文”；
 * - 拖入文件后把 `@path` 追加进草稿。
 *
 * 分层：状态机在 `inline-session.ts`，内联专属钩子在 `inline-hooks.ts`，
 * 通用钩子在 `chat-hooks.ts`，本文件只做装配与版式。
 */

import type { PendingQuestionView } from '../../shared/chat-view.js'
import type { QuestionAnswer } from './questions.js'
import type { SkillRow } from './skills.js'
import { useInline } from './inline-session.js'
import { useQuestionsPoll, useInlineStick } from './inline-hooks.js'
import { useSkillCatalog, useCaretRestore, makeAttachmentImporter } from './chat-hooks.js'
import { usePicker } from './picker.js'
import { restoreCaret } from './composer.js'
import { replaceToken, quoteMention, type TokenHit } from './composer-token.js'
import { renderInlineRows } from './inline-view.js'
import { renderInlineComposer } from './inline-composer.js'
import { createActivityGroup } from './render-turn.js'
import { createQuestionCard } from './question-card.js'
import { questionNavElement } from './question-nav.js'
import { MAX_DROP_FILE_BYTES } from './files.js'
import type { InlineApi, InlineChatDeps, InlineSessionView } from './inline-types.js'

/** `/` 候选、技能目录、光标与拖入文件：输入器一侧的接线。 */
function useInlineComposer(deps: InlineChatDeps, state: ReturnType<typeof useInline>) {
  const React = deps.React
  const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
  const [dragActive, setDragActive] = React.useState(false)
  const boxRef = React.useRef<unknown>(null)
  const inputRef = React.useRef<unknown>(null)
  const caretRef = React.useRef<number | null>(null)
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
  useCaretRestore(React, { inputRef, caretRef, draft: state.draft, restore: restoreCaret })
  useSkillCatalog(React, {
    open: picker.view?.kind === 'slash',
    ...(deps.skills === undefined ? {} : { load: deps.skills }),
    conversationId: state.conversationId,
    setRows: setSkillRows,
  })
  /** 拖入只追加 `@path`：工位消息流不该被附件卡片打断。 */
  const importFiles = makeAttachmentImporter({
    ...(deps.files === undefined ? {} : { files: deps.files }),
    accept: file => file.size <= MAX_DROP_FILE_BYTES,
    onRejected: file => state.setFailure(`${deps.t('chat.drop.tooLarge')}: ${file.name}`),
    onAdded: saved => {
      const draft = state.draft
      state.writeDraft(`${draft}${draft === '' ? '' : ' '}${quoteMention(saved.path)} `)
    },
    onError: message => state.setFailure(message),
  })
  const onDrop = (event: { preventDefault?: () => void; dataTransfer?: { files?: FileList | null } }): void => {
    event.preventDefault?.()
    setDragActive(false)
    const files = event.dataTransfer?.files
    if (files !== undefined && files !== null) void importFiles(files)
  }
  return { skillRows, dragActive, setDragActive, boxRef, inputRef, picker, onDrop }
}

/** 把忙碌态与发送面交给外层：切会话/卸载都要通知，否则工作区会被永久锁住。 */
function useInlineRelay(
  deps: InlineChatDeps,
  state: ReturnType<typeof useInline>,
  props: { onBusy?: (busy: boolean) => void; onReady?: (api: InlineApi) => void },
): void {
  const React = deps.React
  React.useEffect(() => {
    props.onBusy?.(state.busy)
  }, [state.busy])
  React.useEffect(() => {
    props.onReady?.({ conversationId: state.conversationId, busy: state.busy, send: state.send })
  }, [state.conversationId, state.busy])
  React.useEffect(() => () => {
    props.onBusy?.(false)
  }, [])
}

interface InlineViewProps {
  session?: InlineSessionView | null
  onBusy?: (busy: boolean) => void
  onReady?: (api: InlineApi) => void
}

/** 组件本体：跑状态机与钩子，渲染交给 `inlineTree`（即下面的返回值）。 */
function inlineChat(deps: InlineChatDeps, group: unknown, card: unknown, props: InlineViewProps): unknown {
  const React = deps.React
  const state = useInline(deps, props.session ?? null)
  const ask = useQuestionsPoll(deps, state.conversationId)
  const stick = useInlineStick(deps, {
    resetKey: state.conversationId,
    followKey: `${state.turns.length}:${state.live.text}:${state.live.rows.length}`,
  })
  const wiring = useInlineComposer(deps, state)
  useInlineRelay(deps, state, props)

  const leading = deps.onNew === undefined
    ? null
    : React.createElement('button', { type: 'button', className: 'dsdc-ghost', onClick: deps.onNew }, deps.newLabel ?? '')
  const questionCard = card === null || ask.questions.length === 0
    ? null
    : React.createElement(card, {
      batch: ask.questions[0],
      onAnswer: (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean) => ask.answer(batch, answers, cancelled),
    })
  const empty = state.turns.length === 0 && state.live.startedAt === 0 && state.live.text === ''

  return React.createElement(
    'div',
    {
      className: 'dsdc-inline',
      'data-drag': String(wiring.dragActive),
      onDragOver: (event: { preventDefault?: () => void }) => {
        event.preventDefault?.()
        wiring.setDragActive(true)
      },
      onDragLeave: () => wiring.setDragActive(false),
      onDrop: wiring.onDrop,
    },
    questionNavElement({
      React,
      t: deps.t,
      turns: state.turns,
      scrollRef: stick.threadRef,
      layout: 'inline',
    }),
    empty
      ? null
      : React.createElement('div', {
        className: 'dsdc-thread',
        ref: stick.threadRef,
      }, ...renderInlineRows(deps, group, state.turns, state.live, state.hint)),
    state.failure === '' ? null : React.createElement('p', { className: 'dsdc-error' }, state.failure),
    ask.error === '' ? null : React.createElement('p', { className: 'dsdc-error' }, ask.error),
    questionCard,
    renderInlineComposer(deps, {
      draft: state.draft,
      busy: state.busy,
      writeDraft: state.writeDraft,
      send: () => {
        stick.stickRef.current = true
        state.send()
      },
      stop: state.stop,
      picker: wiring.picker,
      skills: wiring.skillRows,
      inputRef: wiring.inputRef,
      boxRef: wiring.boxRef,
      dragActive: wiring.dragActive,
      leading,
    }),
  )
}

/**
 * 创建内联对话组件。
 *
 * @param deps - React、翻译、对话客户端与回复回调。
 */
export function createInlineChat(deps: InlineChatDeps): unknown {
  const ActivityGroup = createActivityGroup(deps)
  const QuestionCard = deps.questions === undefined ? null : createQuestionCard(deps)
  return function InlineChat(props: InlineViewProps = {}): unknown {
    return inlineChat(deps, ActivityGroup, QuestionCard, props)
  }
}
