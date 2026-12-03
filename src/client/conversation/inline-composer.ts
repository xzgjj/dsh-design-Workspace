/**
 * 工位输入器的渲染层。
 *
 * 从 `inline.ts` 拆出来的原因只有一条：`createInlineChat` 同时管会话、流、拖放和
 * 输入器，圈复杂度早就超过门禁；把纯渲染挪出来，状态机才是状态机。
 */

import type { PickerApi } from './picker.js'
import { renderPicker } from './picker.js'
import type { SkillRow } from './skills.js'
import type { ReactApi, Translate } from '../types.js'

/** 输入器依赖：只有状态快照、动作与节点引用。 */
export interface InlineComposerProps {
  draft: string
  busy: boolean
  writeDraft: (value: string) => void
  send: () => void
  stop: () => void
  picker: PickerApi
  skills: SkillRow[]
  inputRef: { current: unknown }
  boxRef: { current: unknown }
  dragActive: boolean
  /** 左下角次要动作（工位的「新建」）。 */
  leading: unknown | null
}

/**
 * 渲染工位输入卡：textarea + 脚注 + `/` 候选。
 *
 * @param deps - React 与翻译。
 * @param props - 状态快照与动作。
 */
export function renderInlineComposer(deps: { React: ReactApi; t: Translate }, props: InlineComposerProps): unknown {
  const React = deps.React
  const t = deps.t
  return React.createElement(
    'div',
    { className: 'dsdc-composer', ref: props.boxRef },
    React.createElement(
      'div',
      { className: 'dsdc-box', 'data-drag': String(props.dragActive), 'data-picker': String(props.picker.view !== null) },
      props.dragActive ? React.createElement('div', { className: 'dsdc-drop' }, t('chat.drop.hint')) : null,
      React.createElement('textarea', {
        className: 'dsdc-input',
        rows: 3,
        value: props.draft,
        placeholder: t('chat.placeholder'),
        'aria-label': t('chat.placeholder'),
        ref: props.inputRef,
        onKeyDown: (event: unknown) => {
          const key = event as { key?: string; shiftKey?: boolean; isComposing?: boolean; preventDefault?: () => void }
          if (props.picker.onKey(key)) return
          if (key.key !== 'Enter' || key.shiftKey === true || key.isComposing === true) return
          key.preventDefault?.()
          props.picker.close()
          props.send()
        },
        onChange: (event: unknown) => {
          const input = event as { target: { value: string; selectionStart?: number | null } }
          props.writeDraft(input.target.value)
          props.picker.sync(input.target.value, input.target.selectionStart ?? input.target.value.length)
        },
        onKeyUp: (event: unknown) => {
          const node = event as { target: { value: string; selectionStart?: number | null } }
          props.picker.sync(node.target.value, node.target.selectionStart ?? node.target.value.length)
        },
        onClick: (event: unknown) => {
          const node = event as { target: { value: string; selectionStart?: number | null } }
          props.picker.sync(node.target.value, node.target.selectionStart ?? node.target.value.length)
        },
        onBlur: () => props.picker.close(),
      }),
      React.createElement(
        'div',
        { className: 'dsdc-composer-foot' },
        props.leading,
        React.createElement('span', { className: 'dsdc-tool-hint' }, t('chat.composer.hint')),
        React.createElement('button', {
          type: 'button',
          className: 'dsdc-btn',
          'data-primary': 'true',
          disabled: props.busy ? false : props.draft.trim() === '',
          onClick: () => {
            props.picker.close()
            if (props.busy) props.stop()
            else props.send()
          },
        }, t(props.busy ? 'chat.stop' : 'chat.send')),
      ),
      renderPicker({ React, t }, props.picker.view, props.skills, {
        pick: index => props.picker.pickIndex(index),
        hover: index => {
          if (props.picker.view === null || props.picker.view.active === index) return
          props.picker.move(index - props.picker.view.active)
        },
      }),
    ),
  )
}
