/**
 * 右侧浏览器页签（P7/P17）：同源 iframe + 批注。
 *
 * 交互按用户截图收敛成两条明确模式，不做"一个手势猜两种意图"：
 * - `region`（框选）：按下拖拽出一块矩形，松手立刻记一条；
 * - `point`（点选）：按下到松手位移不超过 `POINT_TAP_PX`，算一次点选，立刻记一条。
 *
 * "批注一次就自动记录一点"：落手即 POST，不等用户写完说明。
 * 落点先成为一条带序号的批注；底部气泡里的"添加注释"只补写 note（PATCH），
 * 编号与坐标不再变，避免徽标跳位。
 *
 * 批注编排（列表/手势/徽标/发送）统一在 `annotation-session.ts`；本文件只做页签外壳。
 * 工位停靠列（`browser/view.ts`）复用同一套编排，两处不各写一份。
 */

import type { AnnotationMode } from '../../shared/annotations.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { idsOf } from './anno-geometry.js'
import { useAnnotationSession } from './annotation-session.js'
import { renderBar, renderBubble } from './anno-view.js'
import type { AnnotationDispatchPort } from './ports.js'

/** better-sidebar 传给页签组件的最小面（其余字段本页不用）。 */
export interface PreviewTabProps {
  tab: { id: string; type: string; title: string; path?: string; meta?: Record<string, unknown> }
  visible?: boolean
}

/** 页签依赖。 */
export interface PreviewTabDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
  /** 发送端口；缺省表示宿主没有接入对话，工具栏不出现发送按钮。 */
  dispatch?: AnnotationDispatchPort
}

/** 示例页内联 HTML：有 `meta.html` 时用 srcdoc，不再请求页面路由。 */
function htmlOf(props: PreviewTabProps): string {
  const value = props.tab.meta?.html
  return typeof value === 'string' ? value : ''
}

/** 页面地址：内联示例页没有地址，返回空串由顶栏显示"示例页"。 */
function pageUrlOf(props: PreviewTabProps, html: string): string {
  if (html !== '') return ''
  return typeof props.tab.path === 'string' ? props.tab.path : ''
}

/** 预览体：示例页走 srcdoc（同源可批注），工程页走页面路由。 */
function frameNodeOf(deps: PreviewTabDeps, frameRef: { current: HTMLIFrameElement | null }, html: string, url: string, title: string): unknown {
  const common = { ref: frameRef, className: 'dsd-web-frame', title, 'data-testid': 'web-frame' }
  if (html === '') return deps.React.createElement('iframe', { ...common, src: url })
  return deps.React.createElement('iframe', { ...common, srcDoc: html })
}

/**
 * 创建右侧浏览器页签组件。
 *
 * @param deps - React、翻译、宿主 fetch 与可选的发送端口。
 */
export function createWebPreviewTab(deps: PreviewTabDeps): (props: PreviewTabProps) => unknown {
  const h = deps.React.createElement

  return function WebPreviewTab(props: PreviewTabProps): unknown {
    const React = deps.React
    const ids = idsOf(props)
    const html = htmlOf(props)
    const url = pageUrlOf(props, html)
    const frameRef = React.useRef<HTMLIFrameElement | null>(null)
    const zoomRef = React.useRef<number>(1)
    const session = useAnnotationSession({
      React,
      t: deps.t,
      fetchImpl: deps.fetchImpl,
      ids,
      frameRef,
      zoomRef,
      enabled: true,
      visible: props.visible !== false,
      reloadKey: '',
      pageTitle: props.tab.title,
      pageUrl: url,
      ...(deps.dispatch === undefined ? {} : { dispatch: deps.dispatch }),
    })

    const bar = renderBar({
      h,
      t: deps.t,
      mode: session.mode,
      count: session.items.length,
      url: html === '' ? url : deps.t('web.sample.inline'),
      title: props.tab.title,
      onMode: (value: AnnotationMode) => session.setMode(value),
      ...(deps.dispatch === undefined ? {} : { onSend: session.send, sending: session.busy, sent: session.sent }),
    })

    const currentBubble = session.bubble
    const bubble = currentBubble === null || session.api === null
      ? null
      : renderBubble({
        h,
        t: deps.t,
        state: currentBubble,
        onNote: note => session.setBubble({ ...currentBubble, note }),
        onSave: session.saveNote,
        onDrop: session.dropBubble,
        onClose: () => session.setBubble(null),
      })

    return h('div', { className: 'dsd-web-preview', 'data-mode': session.mode },
      bar,
      session.error === '' ? null : h('p', { className: 'dsd-error', role: 'alert' }, session.error),
      h('div', { className: 'dsd-web-body' }, frameNodeOf(deps, frameRef, html, url, props.tab.title)),
      bubble,
    )
  }
}

export { DEFAULT_PAGE, contextAt, docSizeOf, framePointOf, normalizeBox, toNormalized, POINT_TAP_PX, REGION_MIN_PX } from './anno-geometry.js'
