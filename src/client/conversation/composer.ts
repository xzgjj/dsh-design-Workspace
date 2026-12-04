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

/** 光标同步的通用形态：取值与插标位置，交给选择器。 */
type CaretEvent = { target: { value: string; selectionStart?: number | null } }

function caretSync(picker: ComposerProps['picker']): (event: unknown) => void {
 return (event: unknown): void => {
  const node = event as CaretEvent
  picker.sync(node.target.value, node.target.selectionStart ?? node.target.value.length)
 }
}

/** 附件条：每项可单独移除。 */
function attachmentChips(props: ComposerProps): unknown {
 const { React, t, state } = props
 if (state.attachments.length === 0) return null
 return React.createElement(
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
 )
}

/** 输入框：Enter 发送 / Shift+Enter 换行；光标变化实时喂给选择器。 */
function inputNode(props: ComposerProps): unknown {
 const { React, t, picker, state } = props
 const sync = caretSync(picker)
 return React.createElement('textarea', {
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
   const input = event as CaretEvent
   state.setDraft(input.target.value)
   picker.sync(input.target.value, input.target.selectionStart ?? input.target.value.length)
  },
  onKeyUp: sync,
  onClick: sync,
  onBlur: () => picker.close(),
 })
}

/** 底栏：快捷键提示、统计行与发送/停止按钮。 */
function toolRow(props: ComposerProps): unknown {
 const { React, t, picker, state } = props
 const label = t(state.busy ? 'chat.stop' : 'chat.send')
 return React.createElement(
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
   'aria-label': label,
  }, label),
 )
}

/**
 * 渲染输入器。
 *
 * @param props - 状态、选择器、技能清单与拖放回调。
 */
export function renderComposer(props: ComposerProps): unknown {
 const { React, t, state, picker, dragActive } = props
 const batch = state.pendingQuestions[0]
 const card = props.card
 const failures = state.failure
 return React.createElement(
  'div',
  { className: 'dsdc-composer', ref: props.boxRef },
  batch === undefined || card === null ? null : React.createElement(card, { batch, onAnswer: state.answerQuestions }),
  failures === null ? null : React.createElement('p', { className: 'dsdc-error' }, `${failures.code}: ${failures.message}`),
  React.createElement(
   'div',
   { className: 'dsdc-box', 'data-drag': String(dragActive), 'data-picker': String(picker.view !== null) },
   dragActive ? React.createElement('div', { className: 'dsdc-drop' }, t('chat.drop.hint')) : null,
   attachmentChips(props),
   inputNode(props),
   toolRow(props),
   renderPicker({ React, t }, picker.view, props.skills, {
    pick: index => picker.pickIndex(index),
    hover: index => {
     if (picker.view === null || picker.view.active === index) return
     picker.move(index - picker.view.active)
    },
   }),
  ),
 )
}
