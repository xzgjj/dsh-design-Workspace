/**
 * 对话发送流程（内联与整页共用）：一个 AbortController、一个 busy 位、一条流。
 *
 * 两处对话只在"回合怎么落地"上不同，所以这里只管发送的机械动作：
 * 起流、失败回写、结束后复位；具体把帧写进哪里由调用方给回调。
 */

import type { StreamFrame } from '../../shared/chat-view.js'
import type { ReactApi } from '../types.js'
import type { ChatClient } from './chat-client.js'

export interface SendRunner {
 /** 正在流式接收。 */
 busy: boolean
 start: (input: {
  message: string
  conversationId: string
  onFrame: (frame: StreamFrame) => void
  onFail: (message: string) => void
  /** 用户回合先在本地落地（清空草稿、追加本地回合等）。 */
  onStart?: () => void
 }) => void
 stop: (conversationId: string) => void
}

export function useSendRunner(React: ReactApi, chat: ChatClient): SendRunner {
 const abort = React.useRef<AbortController | null>(null)
 const [busy, setBusy] = React.useState<boolean>(false)

 const start: SendRunner['start'] = input => {
  if (input.message === '' || busy) return
  const controller = new AbortController()
  abort.current = controller
  setBusy(true)
  input.onStart?.()
  void chat
   .stream(input.message, input.conversationId, input.onFrame, controller.signal)
   .catch((error: unknown) => input.onFail(error instanceof Error ? error.message : String(error)))
   .finally(() => {
    setBusy(false)
    abort.current = null
   })
 }

 const stop = (conversationId: string): void => {
  abort.current?.abort()
  void chat.cancel(conversationId)
  setBusy(false)
 }

 return { busy, start, stop }
}

/** Enter 发送、Shift+Enter 换行；其余键交给浏览器。 */
function handleEnter(event: unknown, send: () => void): void {
 const key = event as { key?: string; shiftKey?: boolean; preventDefault?: () => void }
 if (key.key !== 'Enter' || key.shiftKey === true) return
 key.preventDefault?.()
 send()
}

/** 输入行（textarea + 主按钮）；整页与内联只有 rows 与草稿来源不同。 */
export interface ComposerRowDeps {
 React: ReactApi
 value: string
 onChange: (value: string) => void
 onSend: () => void
 onStop: () => void
 busy: boolean
 placeholder: string
 sendLabel: string
 stopLabel: string
 rows?: number
 /** 输入框左下角的次要动作（工位页放「新建」）；缺省不渲染。 */
 leading?: unknown
}

export function renderComposerRow(deps: ComposerRowDeps): unknown {
 const React = deps.React
 return React.createElement(
  'div',
  { className: 'dsdc-composer' },
  React.createElement('textarea', {
   className: 'dsdc-input',
   rows: deps.rows ?? 3,
   value: deps.value,
   placeholder: deps.placeholder,
   'aria-label': deps.placeholder,
   onChange: (event: unknown) => deps.onChange((event as { target: { value: string } }).target.value),
   onKeyDown: (event: unknown) => handleEnter(event, deps.onSend),
  }),
  React.createElement(
   'div',
   { className: 'dsdc-composer-foot' },
   deps.leading ?? null,
   React.createElement(
    'div',
    { className: 'dsdc-input-actions' },
    deps.busy
     ? React.createElement('button', { type: 'button', className: 'dsdc-btn', onClick: deps.onStop }, deps.stopLabel)
     : React.createElement('button', { type: 'button', className: 'dsdc-btn', 'data-primary': 'true', disabled: deps.value.trim() === '', onClick: deps.onSend }, deps.sendLabel),
   ),
  ),
 )
}
