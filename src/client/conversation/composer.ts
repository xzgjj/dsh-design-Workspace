/**
 * 首页输入器：纯渲染 + 选择器接线。
 *
 * 结构只有三层：问题卡、输入卡（附件 chips + textarea + 脚注）、候选浮层。
 * 没有"添加文件 / @引用 / /命令 / 默认模型"按钮：`@`、`/` 都由输入触发，
 * 模型只在设置页选择，顶栏只读展示。
 */

import type { PickerApi } from './picker.js'
import { renderPicker } from './picker.js'
import type { useDialogue } from './dialogue.js'
import type { SkillRow } from './skills.js'
import type { ReactApi, Translate } from '../types.js'

/** 输入器渲染参数。 */
export interface ComposerProps {
  React: ReactApi
  t: Translate
  state: ReturnType<typeof useDialogue>
  picker: PickerApi
  skills: SkillRow[]
  dragActive: boolean
  /** 选择卡组件，由工厂创建一次。 */
  card: unknown
  /** 输入器根节点：外部点击以它为边界收起候选。 */
  boxRef: { current: unknown }
  /** textarea 节点，用于写回后恢复光标。 */
  inputRef: { current: unknown }
  onImport: (files: FileList | File[]) => void
}

function statsLine(t: Translate, stats: { turns: number; steps: number } | null, turns: number): string {
  if (stats === null) return `${turns} ${t('chat.run.turns')}`
  return `${stats.turns} ${t('chat.run.turns')} · ${stats.steps} ${t('chat.run.steps')}`
}

/** 写回后把焦点与光标放回输入框；节点缺失（无 DOM 测试）时静默跳过。 */
export function restoreCaret(ref: { current: unknown }, caret: number): void {
  const node = ref.current as { focus?: () => void; setSelectionRange?: (start: number, end: number) => void } | null
  if (node === null || node === undefined) return
  node.focus?.()
  node.setSelectionRange?.(caret, caret)
}

/**
 * 渲染输入器。
 *
 * @param props - 状态、选择器、技能清单与拖放回调。
 */
export function renderComposer(props: ComposerProps): unknown {
  const { React, t, state, picker, dragActive } = props
  const failures = state.failure
  const batch = state.pendingQuestions[0]
  return React.createElement(
    'div',
    { className: 'dsdc-composer', ref: props.boxRef },
    batch === undefined || props.card === null
      ? null
      : React.createElement(props.card, { batch, onAnswer: state.answerQuestions }),
    failures === null ? null : React.createElement('p', { className: 'dsdc-error' }, `${failures.code}: ${failures.message}`),
    React.createElement(
      'div',
      { className: 'dsdc-box', 'data-drag': String(dragActive), 'data-picker': String(picker.view !== null) },
      dragActive ? React.createElement('div', { className: 'dsdc-drop' }, t('chat.drop.hint')) : null,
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
            'aria-label': `${t('chat.attach.remove')}: ${item.name}`,
            onClick: () => state.removeAttachment(item.path),
          }, '×'),
        )),
      ),
      React.createElement('textarea', {
        className: 'dsdc-input',
        rows: 1,
        value: state.draft,
        placeholder: t('chat.placeholder'),
        'aria-label': t('chat.placeholder'),
        ref: props.inputRef,
        onKeyDown: (event: unknown) => {
          const key = event as { key?: string; shiftKey?: boolean; preventDefault?: () => void }
          if (picker.onKey(key)) return
          if (key.key !== 'Enter' || key.shiftKey === true) return
          key.preventDefault?.()
          state.send()
          picker.close()
        },
        onChange: (event: unknown) => {
          const input = event as { target: { value: string; selectionStart?: number | null } }
          state.setDraft(input.target.value)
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
        { className: 'dsdc-tools' },
        React.createElement('span', { className: 'dsdc-tool-hint' }, t('chat.composer.hint')),
        React.createElement('span', { className: 'dsdc-stats-line' }, statsLine(t, state.stats, state.dialogue.turns.length)),
        React.createElement('button', {
          type: 'button',
          className: 'dsdc-send',
          'data-primary': 'true',
          disabled: state.busy ? false : state.draft.trim() === '',
          onClick: () => {
            picker.close()
            if (state.busy) state.stop()
            else state.send()
          },
          'aria-label': t(state.busy ? 'chat.stop' : 'chat.send'),
        }, t(state.busy ? 'chat.stop' : 'chat.send')),
      ),
      renderPicker({ React, t }, picker.view, props.skills, {
        pick: index => picker.pickIndex(index),
        hover: index => {
          if (picker.view === null || picker.view.active === index) return
          picker.move(index - picker.view.active)
        },
      }),
    ),
    React.createElement('div', { className: 'dsdc-hint' }, t('chat.hint')),
  )
}
