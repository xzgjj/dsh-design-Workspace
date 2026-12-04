/**
 * `ask_user_question` 选择卡：一次一题的选择流。
 *
 * 对标 DeepSeek Harness 的 `QuestionComposer`（`packages/client/ui-user-questions`）：
 * 一批多题不再平铺，而是「一题一屏 + `1 / N` 进度 + 单选即进下一题 +
 * 底部『跳过本题 / 下一题·确定』+ 提交前校验回跳」。平铺那版把整批题一次画完，
 * 卡片无限长、每道题各带一个自由输入，用户点完第一题后『确定』仍然禁用，
 * 看起来就是"点了没反应、停住不动"。
 *
 * 组件只收集答案，提交由 `onAnswer` 交给对话状态机；答案最终由宿主的工具结果承载。
 */

import type { PendingQuestionView, QuestionItemView } from '../../shared/chat-view.js'
import {
  answersOf, draftAfterPick, draftAfterTyping, draftAnswered, draftsOf, emptyDraft,
  firstIncomplete, parseRecommended, type QuestionAnswer, type QuestionDraft,
} from './questions.js'
import type { ReactApi, Translate } from '../types.js'

type El = (type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]) => unknown

/** 自由输入里按 Enter 继续；输入法组字中的 Enter 和 Shift+Enter 都留给输入框。 */
function continuesOnEnter(event: unknown): boolean {
  const typed = event as { key?: string; shiftKey?: boolean; nativeEvent?: { isComposing?: boolean; keyCode?: number } }
  if (typed.key !== 'Enter' || typed.shiftKey === true) return false
  return typed.nativeEvent?.isComposing !== true && typed.nativeEvent?.keyCode !== 229
}

/** 选项标记：单选是序号，多选是勾选框；都随选中态换色。 */
function markOf(el: El, question: QuestionItemView, active: boolean, order: number): unknown {
  const className = question.multiSelect === true ? 'dsdc-q-mark dsdc-q-mark--check' : 'dsdc-q-mark'
  return el('span', { className, 'data-active': String(active), 'aria-hidden': true }, String(order + 1))
}

/** 一行选项：标题 + 可选说明 + 推荐徽标。 */
function optionOf(ctx: {
  el: El
  t: Translate
  question: QuestionItemView
  draft: QuestionDraft
  onPick: (label: string) => void
}, label: string, description: string | null, order: number): unknown {
  const { el, t, question, draft, onPick } = ctx
  const active = draft.selected.includes(label)
  const display = parseRecommended(label)
  const copy = el('span', { className: 'dsdc-q-copy' },
    el('span', { className: 'dsdc-q-line' },
      el('span', { className: 'dsdc-q-label' }, display.label),
      display.recommended ? el('span', { className: 'dsdc-q-badge' }, t('chat.question.recommended')) : null,
    ),
    description === null ? null : el('span', { className: 'dsdc-q-desc' }, description),
  )
  return el('button', {
    key: label,
    type: 'button',
    className: 'dsdc-q-option',
    role: question.multiSelect === true ? 'checkbox' : 'radio',
    'aria-checked': String(active),
    'aria-label': display.label,
    'data-active': String(active),
    onClick: () => onPick(label),
  }, markOf(el, question, active, order), copy)
}

/** 自由输入：有选项时是一行内嵌输入，没有选项时是直接作答的多行框。 */
function customOf(ctx: {
  el: El
  t: Translate
  question: QuestionItemView
  draft: QuestionDraft
  onType: (value: string) => void
  onContinue: () => void
}): unknown {
  const { el, t, question, draft, onType, onContinue } = ctx
  const input = (multiline: boolean): unknown => el(multiline ? 'textarea' : 'input', {
    className: multiline ? 'dsdc-q-custom dsdc-q-custom--area' : 'dsdc-q-custom',
    ...(multiline ? { rows: 2, autoFocus: true } : { type: 'text' }),
    placeholder: t('chat.question.custom'),
    'aria-label': t('chat.question.custom'),
    value: draft.custom,
    onChange: (event: unknown) => onType((event as { target: { value: string } }).target.value),
    onKeyDown: (event: unknown) => {
      if (!continuesOnEnter(event)) return
      ;(event as { preventDefault?: () => void }).preventDefault?.()
      onContinue()
    },
  })
  if (question.options.length === 0) return input(true)
  return el('div', { className: 'dsdc-q-custom-row', 'data-filled': String(draft.custom.trim() !== '') },
    el('span', { className: 'dsdc-q-mark dsdc-q-mark--edit', 'aria-hidden': true }, '✎'),
    input(false),
  )
}

/** 卡片正文：题目说明 + 选项 + 自由输入。 */
function bodyOf(ctx: {
  el: El
  t: Translate
  question: QuestionItemView
  draft: QuestionDraft
  onPick: (label: string) => void
  onType: (value: string) => void
  onContinue: () => void
}): unknown {
  const { el, t, question, draft } = ctx
  return el('div', { className: 'dsdc-q-body', 'data-question-scroll': 'true' },
    question.detail === null ? null : el('p', { className: 'dsdc-q-detail' }, question.detail),
    el('div', {
      className: 'dsdc-q-options',
      role: question.multiSelect === true ? 'group' : 'radiogroup',
    },
    ...question.options.map((option, order) => optionOf(ctx, option.label, option.description, order)),
    customOf(ctx),
    ),
  )
}

/** 卡片脚：翻页进度 + 校验提示 + 跳过本题 / 下一题·确定。 */
function footOf(ctx: {
  el: El
  t: Translate
  at: number
  total: number
  error: string
  answered: boolean
  onPrev: () => void
  onNext: () => void
  onSkip: () => void
  onPrimary: () => void
}): unknown {
  const { el, t, at, total, error, answered } = ctx
  const last = at >= total - 1
  return el('footer', { className: 'dsdc-q-foot' },
    el('div', { className: 'dsdc-q-pager' },
      el('button', {
        type: 'button', className: 'dsdc-q-nav', 'aria-label': t('chat.question.prev'),
        disabled: at === 0, onClick: ctx.onPrev,
      }, '‹'),
      el('span', { className: 'dsdc-q-step' }, `${at + 1} / ${total}`),
      el('button', {
        type: 'button', className: 'dsdc-q-nav', 'aria-label': t('chat.question.next'),
        disabled: last, onClick: ctx.onNext,
      }, '›'),
    ),
    el('span', { className: 'dsdc-q-error', role: 'status' }, error),
    el('div', { className: 'dsdc-q-actions' },
      el('button', { type: 'button', className: 'dsdc-btn', onClick: ctx.onSkip }, t('chat.question.skipOne')),
      el('button', {
        type: 'button',
        className: 'dsdc-btn',
        'data-primary': 'true',
        disabled: !last && !answered,
        onClick: ctx.onPrimary,
      }, t(last ? 'chat.question.confirm' : 'chat.question.next')),
    ),
  )
}

/**
 * 创建选择卡组件（只创建一次，避免每帧重挂）。
 *
 * @param deps - React 与翻译。
 */
export function createQuestionCard(deps: { React: ReactApi; t: Translate }): unknown {
  const React = deps.React
  const t = deps.t
  return function QuestionCard(props: {
    batch: PendingQuestionView
    onAnswer: (batch: PendingQuestionView, answers: QuestionAnswer[], cancelled?: boolean) => void
  }): unknown {
    const batch = props.batch
    const questions = batch.questions
    const [index, setIndex] = React.useState(0)
    const [drafts, setDrafts] = React.useState<QuestionDraft[]>(draftsOf(questions))
    const [error, setError] = React.useState('')
    // 换一批题（同一 rpcId 的重放不算）才清草稿：轮询每 1.2s 换一次对象，
    // 按对象身份清空会把用户刚点的选项抹掉。
    React.useEffect(() => {
      setIndex(0)
      setDrafts(draftsOf(questions))
      setError('')
    }, [batch.rpcId])
    const el: El = React.createElement as unknown as El
    const total = questions.length
    const at = Math.min(index, Math.max(0, total - 1))
    const question = questions[at]
    if (question === undefined) return null
    const draft = drafts[at] ?? emptyDraft()

    const write = (values: QuestionDraft[], to: number): void => {
      setDrafts(values)
      setIndex(to)
      setError('')
    }
    const submit = (values: QuestionDraft[]): void => {
      props.onAnswer(batch, answersOf(questions, values))
    }
    /** 往后走：还有下一题就翻页，最后一题才校验整批并提交。 */
    const advance = (values: QuestionDraft[]): void => {
      if (at < total - 1) {
        write(values, at + 1)
        return
      }
      const missing = firstIncomplete(values)
      if (missing >= 0) {
        setDrafts(values)
        setIndex(missing)
        setError(t('chat.question.incomplete'))
        return
      }
      submit(values)
    }
    const replaceAt = (next: QuestionDraft): QuestionDraft[] =>
      drafts.map((item, itemIndex) => (itemIndex === at ? next : item))
    const pick = (label: string): void => {
      const next = draftAfterPick(question, draft, label)
      // 单选点完即进下一题，和 Harness 一致；多选留在本题继续勾。
      if (question.multiSelect !== true) advance(replaceAt(next))
      else write(replaceAt(next), at)
    }
    const type = (value: string): void => write(replaceAt(draftAfterTyping(question, draft, value)), at)
    const continueFlow = (): void => {
      if (!draftAnswered(draft)) {
        setError(t('chat.question.unanswered'))
        return
      }
      advance(drafts)
    }

    return el('div', { className: 'dsdc-q', role: 'group', 'aria-label': question.header ?? t('chat.question.title'), 'data-step': String(at) },
      el('header', { className: 'dsdc-q-head' },
        el('div', { className: 'dsdc-q-heading' },
          question.header === null ? null : el('span', { className: 'dsdc-q-eyebrow' }, question.header),
          el('h2', { className: 'dsdc-q-title' }, question.question),
        ),
        el('button', {
          type: 'button', className: 'dsdc-q-close', 'aria-label': t('chat.question.dismiss'),
          onClick: () => props.onAnswer(batch, [], true),
        }, '×'),
      ),
      bodyOf({ el, t, question, draft, onPick: pick, onType: type, onContinue: continueFlow }),
      footOf({
        el, t, at, total, error, answered: draftAnswered(draft),
        onPrev: () => write(drafts, Math.max(0, at - 1)),
        onNext: () => write(drafts, Math.min(total - 1, at + 1)),
        onSkip: () => advance(replaceAt({ selected: [], custom: '', skipped: true })),
        onPrimary: continueFlow,
      }),
    )
  }
}
