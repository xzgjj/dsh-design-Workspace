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
 * 发送走 `AnnotationDispatchPort`：本文件不认识对话域，也不拼 /rea/chat。
 * 几何见 `anno-geometry.ts`，绘制见 `anno-marks.ts`，手势见
 * `anno-interaction.ts`，动作见 `annotation-actions.ts`；本文件只做状态编排。
 */

import type { Annotation, AnnotationMode } from '../../shared/annotations.js'
import { renderAnnotationBrief } from '../../shared/annotation-brief.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { createAnnotationApi } from './anno-api.js'
import { createAndReveal, dropItem, saveBubble, sendBrief, type ActionSink, type Bubble } from './annotation-actions.js'
import { idsOf } from './anno-geometry.js'
import { bindAnnotationInteraction } from './anno-interaction.js'
import { drawMarks } from './anno-marks.js'
import type { AnnotationDispatchPort, AnnotationStorePort } from './ports.js'
import { renderBar, renderBubble } from './anno-view.js'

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

interface AnnotationIds {
  projectId: string
  page: string
}

/** 示例页内联 HTML：有 `meta.html` 时用 srcdoc，不再请求页面路由。 */
function htmlOf(props: PreviewTabProps): string {
  const value = props.tab.meta?.html
  return typeof value === 'string' ? value : ''
}

/** 列表：页签打开或页面切换时重读；切换页面先清空旧页批注，避免误发到新页。 */
function useListEffect(deps: PreviewTabDeps, ids: AnnotationIds | null, idsKey: string, sink: ActionSink): void {
  deps.React.useEffect(() => {
    if (ids === null) return undefined
    sink.items([])
    sink.bubble(null)
    sink.sent(false)
    sink.error('')
    let alive = true
    void createAnnotationApi(deps.fetchImpl, deps.t, ids).list().then(made => {
      if (!alive) return
      if (made.items !== undefined) sink.items(made.items)
      sink.error(made.error ?? '')
    })
    return () => {
      alive = false
    }
  }, [idsKey])
}

/** 交互：事件挂在 iframe 内容上；iframe 尚未加载完时等 load 再绑。 */
function useInteractionEffect(deps: PreviewTabDeps, frameRef: { current: HTMLIFrameElement | null }, api: AnnotationStorePort | null, idsKey: string, sink: ActionSink, modeRef: { current: AnnotationMode }): void {
  deps.React.useEffect(() => {
    const frame = frameRef.current
    if (frame === null || api === null) return undefined
    let unbind: (() => void) | null = null
    const bind = (): void => {
      unbind?.()
      unbind = bindAnnotationInteraction({ frame, modeRef, onCreate: input => void createAndReveal(api, input, sink) })
    }
    if (frame.contentDocument?.readyState === 'complete') bind()
    frame.addEventListener('load', bind)
    return () => {
      frame.removeEventListener('load', bind)
      unbind?.()
    }
  }, [idsKey])
}

/** 切模式时更新页面内的光标提示（iframe 文档不继承父层样式）。 */
function useCursorEffect(deps: PreviewTabDeps, mode: AnnotationMode, frameRef: { current: HTMLIFrameElement | null }): void {
  deps.React.useEffect(() => {
    const body = frameRef.current?.contentDocument?.body
    if (body === undefined || body === null) return
    body.style.cursor = mode === 'region' ? 'crosshair' : 'pointer'
  }, [mode])
}

/** 徽标跟随 items 与页面尺寸重建；窗口缩放会改变文档宽度，故一并监听。 */
function useMarksEffect(deps: PreviewTabDeps, frameRef: { current: HTMLIFrameElement | null }, items: Annotation[], ids: AnnotationIds | null, idsKey: string, setBubble: (next: Bubble | null) => void): void {
  deps.React.useEffect(() => {
    const frame = frameRef.current
    if (frame === null || ids === null) return undefined
    const paint = (): void => drawMarks(frame, items, item => setBubble({ id: item.id, note: item.note, seq: item.seq }))
    const win = frame.contentWindow
    paint()
    win?.addEventListener('resize', paint)
    return () => win?.removeEventListener('resize', paint)
  }, [items, idsKey])
}

/** 页面地址：内联示例页没有地址，返回空串由顶栏显示"示例页"。 */
function pageUrlOf(props: PreviewTabProps, html: string): string {
  if (html !== '') return ''
  return typeof props.tab.path === 'string' ? props.tab.path : ''
}

/** 发送一回合；ref 做同步闸门，防止连点发两条。 */
function sendNow(deps: PreviewTabDeps, title: string, url: string, items: Annotation[], sink: ActionSink, guard: { current: boolean }): void {
  if (deps.dispatch === undefined || guard.current) return
  guard.current = true
  const brief = renderAnnotationBrief({ pageTitle: title, pageUrl: url, items })
  void sendBrief(deps.dispatch, brief, sink).finally(() => {
    guard.current = false
  })
}

/** 底部气泡；没有气泡、没有 ids 或没有 api 时不渲染。 */
function bubbleNodeOf(deps: PreviewTabDeps, api: AnnotationStorePort | null, bubble: Bubble | null, sink: ActionSink, setBubble: (next: Bubble | null) => void): unknown {
  if (api === null || bubble === null) return null
  return renderBubble({
    h: deps.React.createElement,
    t: deps.t,
    state: bubble,
    onNote: note => setBubble({ ...bubble, note }),
    onSave: () => void saveBubble(api, bubble, sink),
    onDrop: () => void dropItem(api, bubble.id, bubble, sink),
    onClose: () => setBubble(null),
  })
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
    const idsKey = ids === null ? '' : `${ids.projectId}/${ids.page}`
    const [mode, setMode] = React.useState<AnnotationMode>('region')
    const [items, setItems] = React.useState<Annotation[]>([])
    const [bubble, setBubble] = React.useState<Bubble | null>(null)
    const [error, setError] = React.useState('')
    const [sent, setSent] = React.useState(false)
    const [busy, setBusy] = React.useState(false)
    const frameRef = React.useRef<HTMLIFrameElement | null>(null)
    // 发送是"一回合"，连点两次会发两条消息；用 ref 做同步闸门（state 落后一帧）。
    const sendingRef = React.useRef<boolean>(false)
    // 事件闭包读 ref，避免切模式时重绑监听。
    const modeRef = React.useRef<AnnotationMode>(mode)
    modeRef.current = mode
    const sink: ActionSink = { items: setItems, bubble: setBubble, error: setError, sent: setSent, busy: setBusy }
    const api = ids === null ? null : createAnnotationApi(deps.fetchImpl, deps.t, ids)
    const html = htmlOf(props)
    const url = pageUrlOf(props, html)

    useListEffect(deps, ids, idsKey, sink)
    useInteractionEffect(deps, frameRef, api, idsKey, sink, modeRef)
    useCursorEffect(deps, mode, frameRef)
    useMarksEffect(deps, frameRef, items, ids, idsKey, setBubble)

    const bar = renderBar({
      h, t: deps.t, mode, count: items.length, url: html === '' ? url : deps.t('web.sample.inline'), title: props.tab.title,
      onMode: value => {
        setMode(value)
        setBubble(null)
      },
      ...(deps.dispatch === undefined ? {} : {
        onSend: () => sendNow(deps, props.tab.title, url, items, sink, sendingRef),
        sending: busy,
        sent,
      }),
    })

    return h('div', { className: 'dsd-web-preview', 'data-mode': mode },
      bar,
      error === '' ? null : h('p', { className: 'dsd-error', role: 'alert' }, error),
      h('div', { className: 'dsd-web-body' }, frameNodeOf(deps, frameRef, html, url, props.tab.title)),
      bubbleNodeOf(deps, api, bubble, sink, setBubble),
    )
  }
}

export { DEFAULT_PAGE, normalizeBox, POINT_TAP_PX, REGION_MIN_PX } from './anno-geometry.js'
