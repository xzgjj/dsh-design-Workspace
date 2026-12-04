/**
 * 工位右侧的浏览器面板（P26）。
 *
 * 三段顺序是硬约束（批注栏在浏览器上方）：
 *   chrome（刷新 / 地址 / 打开 / 缩放） → annotation（开关 / 框选 / 点选 / 计数 / 发送）
 *   → content（iframe 或空白态）。
 *
 * 空白态不是错误页：没有页面时只挂一行提示，不加载示例、不渲染骨架。
 * 外部页（跨源）允许浏览，但批注关闭并给出原因——读不到 DOM 就不伪造段落定位。
 *
 * 批注编排复用 `web/annotation-session.ts`；本文件不认识工位与会话，只收端口。
 */

import type { AnnotationMode } from '../../shared/annotations.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import {
  type BrowserRequest,
  addressLabel,
  isBlank,
  resolveAddress,
  stepZoom,
  zoomFrameStyle,
  zoomPercent,
} from './model.js'
import { useAnnotationSession } from '../web/annotation-session.js'
import { renderBubble } from '../web/anno-view.js'

/** 面板依赖。 */
export interface BrowserViewDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
  /** 把批注提示词交给当前工位会话；缺省表示没有对话，只显示批注不发。 */
  onSend?: (brief: string) => Promise<{ ok: boolean; message: string }>
  /** 备通道：在宿主右侧栏另开一个页签；缺省时不显示按钮。 */
  onOpenTab?: (request: BrowserRequest) => void
}

/** 面板属性：页面、可见性、缩放与修订令牌都由工位控制。 */
export interface BrowserViewProps {
  /** 当前页 `request` 为空表示空白页。 */
  request: BrowserRequest | null
  /** 当前页手输地址；由页签对象保存，切页不串地址。 */
  manual: string
  /** 当前页签 id；切页时重置地址草稿。 */
  activeId: string
  visible: boolean
  zoom: number
  /** 新 revision 递增；用来强制 iframe 重新加载。 */
  refreshToken: number
  onZoom: (value: number) => void
  /** 地址栏提交：写回当前页；空串表示回到页面对象本身。 */
  onNavigate: (manual: string) => void
}

/** 地址栏输入与 iframe 地址。手动地址优先于工程页，用于"输入网址浏览"。 */
function srcOf(request: BrowserRequest | null, manual: string, reload: number): { src?: string; srcDoc?: string } {
  if (manual !== '') return { src: `${manual}${manual.includes('?') ? '&' : '?'}dsd=${String(reload)}` }
  if (request === null) return {}
  if (request.html !== undefined && request.html !== '') return { srcDoc: request.html }
  return { src: `${request.url}${request.url.includes('?') ? '&' : '?'}dsd=${String(reload)}` }
}

/** 缩放控件：− / 百分比 / ＋；百分比按钮兼作回到 100%。 */
function zoomNode(deps: BrowserViewDeps, zoom: number, onZoom: (value: number) => void): unknown {
  const h = deps.React.createElement
  return h('div', { className: 'dsd-browser-zoom', role: 'group', 'aria-label': deps.t('browser.zoom.label') },
    h('button', { type: 'button', className: 'dsd-browser-icon', title: deps.t('browser.zoom.out'), 'aria-label': deps.t('browser.zoom.out'), onClick: () => onZoom(stepZoom(zoom, -0.1)) }, '−'),
    h('button', { type: 'button', className: 'dsd-browser-zoom-value', title: deps.t('browser.zoom.reset'), onClick: () => onZoom(1) }, zoomPercent(zoom)),
    h('button', { type: 'button', className: 'dsd-browser-icon', title: deps.t('browser.zoom.in'), 'aria-label': deps.t('browser.zoom.in'), onClick: () => onZoom(stepZoom(zoom, 0.1)) }, '＋'),
  )
}

/** 批注栏：开关 + 两种模式 + 计数 + 清空 + 发送。放在浏览器上方。 */
function annoNode(context: {
  deps: BrowserViewDeps
  session: ReturnType<typeof useAnnotationSession>
  enabled: boolean
  reason: string
  onToggle: () => void
  hasSender: boolean
}): unknown {
  const { deps, session, enabled, reason } = context
  const h = deps.React.createElement
  const modes = session.mode
  const modeButton = (value: AnnotationMode, label: string): unknown => h('button', {
    type: 'button',
    key: value,
    className: 'dsd-anno-mode',
    'data-active': String(modes === value),
    'aria-pressed': String(modes === value),
    disabled: !enabled,
    title: label,
    onClick: () => session.setMode(value),
  }, label)
  return h('div', { className: 'dsd-anno-bar', 'data-enabled': String(enabled) },
    h('button', {
      type: 'button',
      className: 'dsd-anno-toggle',
      'aria-pressed': String(enabled),
      disabled: reason !== '',
      title: reason === '' ? deps.t('browser.annotate.toggle') : reason,
      onClick: context.onToggle,
    }, deps.t('browser.annotate.toggle')),
    h('div', { className: 'dsd-anno-modes', role: 'group', 'aria-label': deps.t('browser.annotate.toggle') },
      modeButton('region', deps.t('web.annotate.region')),
      modeButton('point', deps.t('web.annotate.point')),
    ),
    h('span', { className: 'dsd-anno-count', title: deps.t('browser.annotate.count') }, String(session.items.length)),
    h('button', {
      type: 'button',
      className: 'dsd-anno-clear',
      disabled: !enabled || session.items.length === 0,
      onClick: session.clear,
    }, deps.t('browser.annotate.clear')),
    h('span', { className: 'dsd-anno-hint' }, reason),
    context.hasSender ? h('button', {
      type: 'button',
      className: 'dsd-anno-send',
      'data-sent': String(session.sent),
      disabled: session.busy || session.items.length === 0 || !enabled,
      title: session.items.length === 0 ? deps.t('web.annotate.sendEmpty') : deps.t('web.annotate.send'),
      onClick: session.send,
    }, session.busy
      ? deps.t('web.annotate.sending')
      : session.sent ? deps.t('web.annotate.sent') : `${deps.t('web.annotate.send')} · ${String(session.items.length)}`) : null,
  )
}

/**
 * 创建浏览器面板组件。
 *
 * @param deps - React、翻译、fetch 与可选的批注发送端口。
 */
export function createBrowserView(deps: BrowserViewDeps): (props: BrowserViewProps) => unknown {
  const h = deps.React.createElement

  return function BrowserView(props: BrowserViewProps): unknown {
    const React = deps.React
    const [enabled, setEnabled] = React.useState(false)
    const [address, setAddress] = React.useState('')
    const [reload, setReload] = React.useState(0)
    const [note, setNote] = React.useState('')
    const frameRef = React.useRef<HTMLIFrameElement | null>(null)
    const zoomRef = React.useRef<number>(props.zoom)
    zoomRef.current = props.zoom

    // 切页签/生成新版/地址变化：清掉输入的草稿，地址栏回到当前页对象。
    React.useEffect(() => {
      setAddress('')
      setReload(0)
      setNote('')
    }, [props.activeId, props.request?.url, props.manual])

    const manual = props.manual ?? ''
    const navigate = props.onNavigate ?? ((): void => {})
    // 新 revision 直接进 iframe key：key 变化会重建 frame，避免"同一地址读缓存"。
    const ids = manual === '' && props.request !== null
      ? { projectId: props.request.projectId, page: props.request.page }
      : null
    const session = useAnnotationSession({
      React,
      t: deps.t,
      fetchImpl: deps.fetchImpl,
      ids,
      frameRef,
      zoomRef,
      enabled,
      visible: props.visible,
      reloadKey: `${String(props.refreshToken)}:${manual}`,
      pageTitle: props.request?.title ?? '',
      pageUrl: manual === '' ? (props.request?.url ?? '') : manual,
      ...(deps.onSend === undefined ? {} : { dispatch: deps.onSend }),
    })

    const blank = isBlank(props.request) && manual === ''
    const reason = ids === null
      ? (manual === '' ? deps.t('browser.annotate.noPage') : deps.t('browser.annotate.external'))
      : ''
    const src = srcOf(props.request, manual, reload)

    const go = (): void => {
      const made = resolveAddress(address)
      if (made.kind === 'invalid') {
        setNote(deps.t('browser.address.invalid'))
        return
      }
      // 输入回当前工程页：退出"手动浏览"模式，批注重新可用。
      if (props.request !== null && made.kind === 'page' && made.url === props.request.url) {
        navigate('')
        setAddress('')
        setNote('')
        setEnabled(false)
        return
      }
      navigate(made.url)
      setAddress(made.url)
      setNote(made.kind === 'external' ? deps.t('browser.annotate.external') : '')
      setEnabled(false)
    }

    const chrome = h('div', { className: 'dsd-browser-chrome' },
      h('button', {
        type: 'button',
        className: 'dsd-browser-icon',
        title: deps.t('browser.refresh'),
        'aria-label': deps.t('browser.refresh'),
        onClick: () => setReload(value => value + 1),
      }, '↻'),
      h('input', {
        className: 'dsd-browser-address',
        value: address === '' ? addressLabel(props.request, manual) : address,
        placeholder: deps.t('browser.address.placeholder'),
        'aria-label': deps.t('browser.address.placeholder'),
        onChange: (event: { target?: { value?: string } }) => setAddress(String(event.target?.value ?? '')),
        onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
          if (event.key !== 'Enter') return
          event.preventDefault?.()
          go()
        },
      }),
      h('button', { type: 'button', className: 'dsd-browser-go', onClick: go }, deps.t('browser.open')),
      zoomNode(deps, props.zoom, props.onZoom),
      props.request !== null && deps.onOpenTab !== undefined
        ? h('button', {
          type: 'button',
          className: 'dsd-browser-icon',
          title: deps.t('web.tab.title'),
          'aria-label': deps.t('web.tab.title'),
          onClick: () => deps.onOpenTab?.(props.request as BrowserRequest),
        }, '⧉')
        : null,
    )

    const annotation = annoNode({
      deps,
      session,
      enabled,
      reason,
      hasSender: deps.onSend !== undefined,
      onToggle: () => setEnabled(!enabled),
    })

    const body = blank
      ? h('div', { className: 'dsd-browser-empty' }, h('span', { className: 'dsd-browser-empty-hint' }, deps.t('browser.address.placeholder')))
      : h('div', { className: 'dsd-browser-viewport' },
        h('iframe', {
          key: `${manual}|${String(reload)}|${String(props.refreshToken)}|${props.request?.url ?? ''}`,
          ref: frameRef,
          className: 'dsd-browser-frame',
          title: props.request?.title ?? deps.t('dock.browser'),
          style: zoomFrameStyle(props.zoom),
          ...src,
        }),
      )

    const currentBubble = session.bubble
    const bubble = currentBubble === null || session.api === null
      ? null
      : renderBubble({
        h,
        t: deps.t,
        state: currentBubble,
        onNote: value => session.setBubble({ ...currentBubble, note: value }),
        onSave: session.saveNote,
        onDrop: session.dropBubble,
        onClose: () => session.setBubble(null),
      })

    const error = session.error !== '' ? session.error : note
    return h('div', { className: 'dsd-browser', 'data-visible': String(props.visible), 'data-annotate': String(enabled) },
      chrome,
      annotation,
      error === '' ? null : h('p', { className: 'dsd-error dsd-browser-error', role: 'alert' }, error),
      body,
      bubble,
    )
  }
}

export { addressLabel }
