/**
 * 批注界面零件（P7）：顶栏（模式切换 + 计数）与底部气泡（补写注释/删除）。
 *
 * 只拼装元素，不持有状态：点击回调由组件传入，避免这里出现"第二个真相"。
 */

import type { AnnotationMode } from '../../shared/annotations.js'
import type { ReactApi, Translate } from '../types.js'

/** 组件用到的最小 React 面。 */
type H = ReactApi['createElement']

/** 顶栏所需。 */
export interface BarDeps {
  h: H
  t: Translate
  mode: AnnotationMode
  count: number
  url: string
  title: string
  onMode(value: AnnotationMode): void
  /** 发送给助手；缺省表示宿主未接入对话，按钮不出现。 */
  onSend?: () => void
  /** 正在发送：按钮禁用并显示进度文案。 */
  sending?: boolean
  /** 已发送：按钮回到可再发，但文案提示上一次已送出。 */
  sent?: boolean
}

/** 气泡所需。 */
export interface BubbleDeps {
  h: H
  t: Translate
  state: { id: string; note: string; seq: number }
  onNote(note: string): void
  onSave(): void
  onDrop(): void
  onClose(): void
}

/** 顶栏：正在注释 + URL + 两个模式按钮 + 条数 + 发送。 */
export function renderBar(deps: BarDeps): unknown {
  const button = (value: AnnotationMode, label: string): unknown =>
    deps.h('button', {
      type: 'button',
      key: value,
      className: 'dsd-anno-mode',
      'data-active': String(deps.mode === value),
      title: label,
      'aria-pressed': String(deps.mode === value),
      onClick: () => deps.onMode(value),
    }, label)

  const sending = deps.sending === true
  const sent = deps.sent === true
  const sendLabel = sending
    ? deps.t('web.annotate.sending')
    : sent
      ? deps.t('web.annotate.sent')
      : `${deps.t('web.annotate.send')} · ${String(deps.count)}`
  const sendButton = deps.onSend === undefined
    ? null
    : deps.h('button', {
      type: 'button',
      className: 'dsd-anno-send',
      'data-sent': String(sent),
      disabled: sending || deps.count === 0,
      title: deps.count === 0 ? deps.t('web.annotate.sendEmpty') : deps.t('web.annotate.send'),
      onClick: () => deps.onSend?.(),
    }, sendLabel)

  return deps.h('header', { className: 'dsd-web-bar' },
    deps.h('span', { className: 'dsd-web-bar-title' }, deps.t('web.annotate.annotating')),
    deps.h('span', { className: 'dsd-web-bar-url' }, deps.url),
    deps.h('div', { className: 'dsd-anno-modes', role: 'group', 'aria-label': deps.t('web.tab.title') },
      button('region', deps.t('web.annotate.region')),
      button('point', deps.t('web.annotate.point')),
    ),
    deps.h('span', { className: 'dsd-anno-count' }, `${String(deps.count)}`),
    sendButton,
  )
}

/** 底部气泡：标题带序号，输入框回车即保存，Esc 关闭。 */
export function renderBubble(deps: BubbleDeps): unknown {
  const { h, t, state } = deps
  return h('div', { className: 'dsd-anno-bubble', role: 'dialog' },
    h('span', { className: 'dsd-anno-bubble-title' }, `#${String(state.seq)} ${t('web.annotate.addNote')}`),
    h('input', {
      className: 'dsd-anno-input',
      value: state.note,
      placeholder: t('web.annotate.placeholder'),
      onChange: (event: unknown) => deps.onNote(String((event as { target?: { value?: string } }).target?.value ?? '')),
      onKeyDown: (event: Record<string, unknown>) => {
        if (event.key === 'Enter') deps.onSave()
        if (event.key === 'Escape') deps.onClose()
      },
    }),
    h('button', { type: 'button', className: 'dsd-anno-confirm', title: t('web.annotate.confirm'), onClick: () => deps.onSave() }, '✓'),
    h('button', { type: 'button', className: 'dsd-anno-drop', title: t('web.annotate.remove'), onClick: () => deps.onDrop() }, '×'),
  )
}
