/**
 * `ask_user_question` 选择卡：单选/多选 + 自定义输入 + 取消/提交。
 *
 * 组件只负责收集答案，提交由 `onAnswer` 交给对话状态机；
 * 答案最终由宿主的工具结果承载，不在本地补用户回合。
 */

import type { PendingQuestionView, QuestionItemView } from '../../shared/chat-view.js'
import { buildAnswers, isComplete, type QuestionAnswer } from './questions.js'
import type { ReactApi, Translate } from '../types.js'

/**
 * 创建选择卡组件（只创建一次，避免每帧重挂）。
 *
 * @param deps - React 与翻译。
 */
export function createQuestionCard(deps: { React: ReactApi; t: Translate }): unknown {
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
            'aria-pressed': String((picked[question.id] ?? []).includes(option.label)),
            onClick: () => toggle(question, option.label),
          },
          React.createElement('span', { className: 'dsdc-q-mark', 'aria-hidden': true }),
          React.createElement('span', { className: 'dsdc-q-body' },
            React.createElement('span', { className: 'dsdc-q-label' }, option.label),
            option.description === null ? null : React.createElement('span', { className: 'dsdc-q-desc' }, option.description),
          ),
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
