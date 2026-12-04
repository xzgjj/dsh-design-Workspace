/**
 * 批注会话的公共编排（P26）：把 P7 的五件套接成一套 React 副作用。
 *
 * 右侧页签（`preview-tab`）与工位停靠列（`browser/view`）都从这里起，
 * 保证"列表重读、手势绑定、徽标重画、发送/清空"只有一份实现。
 *
 * 本文件不认识对话域与工位：页面标题、地址与发送端口都由调用方注入。
 */

import type { Annotation, AnnotationMode } from '../../shared/annotations.js'
import { renderAnnotationBrief } from '../../shared/annotation-brief.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { createAnnotationApi } from './anno-api.js'
import { createAndReveal, dropAll, dropItem, saveBubble as saveBubbleNote, sendBrief, type ActionSink, type Bubble } from './annotation-actions.js'
import { bindAnnotationInteraction } from './anno-interaction.js'
import { drawMarks } from './anno-marks.js'
import type { AnnotationDispatchPort, AnnotationStorePort } from './ports.js'

/** 会话依赖；`ids` 为 null 时整段失效（外部页或未绑定工程）。 */
export interface AnnotationSessionDeps {
  React: ReactApi
  t: Translate
  fetchImpl: FetchLike
  ids: { projectId: string; page: string } | null
  frameRef: { current: HTMLIFrameElement | null }
  /** 页面缩放；坐标换算与徽标重画都读它。 */
  zoomRef: { current: number }
  /** 批注开关：关闭时不绑手势、不显示十字光标。 */
  enabled: boolean
  /** 面板可见性；从隐藏切回可见要重画徽标，因为文档宽度变了。 */
  visible: boolean
  /** 页码/修订变化时重读列表；空串表示只随 ids 变化。 */
  reloadKey: string
  pageTitle: string
  pageUrl: string
  dispatch?: AnnotationDispatchPort
}

/** 组件渲染所需的全部批注状态与动作。 */
export interface AnnotationSessionState {
  mode: AnnotationMode
  setMode: (next: AnnotationMode) => void
  items: Annotation[]
  bubble: Bubble | null
  setBubble: (next: Bubble | null) => void
  error: string
  sent: boolean
  busy: boolean
  api: AnnotationStorePort | null
  /** 发送当前全部批注；没有端口或没有批注时安全空转。 */
  send: () => void
  /** 清空当前页全部批注。 */
  clear: () => void
  /** 保存气泡里的说明（序号不变）。 */
  saveNote: () => void
  /** 删除气泡指向的那条。 */
  dropBubble: () => void
}

/** 列表：页签打开、页面变化或修订更新时重读；切页先清空，避免误发到新页。 */
function useListEffect(deps: AnnotationSessionDeps, api: AnnotationStorePort | null, idsKey: string, sink: ActionSink): void {
  deps.React.useEffect(() => {
    if (api === null) {
      sink.items([])
      return undefined
    }
    sink.items([])
    sink.bubble(null)
    sink.sent(false)
    sink.error('')
    let alive = true
    void api.list().then(made => {
      if (!alive) return
      if (made.items !== undefined) sink.items(made.items)
      sink.error(made.error ?? '')
    })
    return () => {
      alive = false
    }
  }, [idsKey, deps.reloadKey])
}

/** 手势：只在开关打开且有工程绑定时绑定；iframe 未加载完时等 load。 */
function useInteractionEffect(deps: AnnotationSessionDeps, api: AnnotationStorePort | null, idsKey: string, sink: ActionSink, modeRef: { current: AnnotationMode }): void {
  deps.React.useEffect(() => {
    const frame = deps.frameRef.current
    if (!deps.enabled || frame === null || api === null) return undefined
    let unbind: (() => void) | null = null
    const bind = (): void => {
      unbind?.()
      unbind = bindAnnotationInteraction({
        frame,
        modeRef,
        zoomRef: deps.zoomRef,
        onCreate: input => void createAndReveal(api, input, sink),
      })
    }
    if (frame.contentDocument?.readyState === 'complete') bind()
    frame.addEventListener('load', bind)
    return () => {
      frame.removeEventListener('load', bind)
      unbind?.()
    }
  }, [idsKey, deps.enabled, deps.reloadKey])
}

/** 光标：iframe 文档不继承父层样式，开关状态也要写进文档；换页/重载后要重写。 */
function useCursorEffect(deps: AnnotationSessionDeps, mode: AnnotationMode, idsKey: string): void {
  deps.React.useEffect(() => {
    const body = deps.frameRef.current?.contentDocument?.body
    if (body === undefined || body === null) return
    body.style.cursor = !deps.enabled ? 'auto' : mode === 'region' ? 'crosshair' : 'pointer'
  }, [mode, deps.enabled, deps.reloadKey, idsKey])
}

/** 徽标：items、可见性、缩放、修订或页面变化都重画；文档加载完成也要补一帧。 */
function useMarksEffect(deps: AnnotationSessionDeps, items: Annotation[], idsKey: string, setBubble: (next: Bubble | null) => void): void {
  deps.React.useEffect(() => {
    const frame = deps.frameRef.current
    if (frame === null || deps.ids === null) return undefined
    const paint = (): void => drawMarks(frame, items, item => setBubble({ id: item.id, note: item.note, seq: item.seq }))
    const win = frame.contentWindow
    paint()
    frame.addEventListener('load', paint)
    win?.addEventListener('resize', paint)
    return () => {
      frame.removeEventListener('load', paint)
      win?.removeEventListener('resize', paint)
    }
  }, [items, idsKey, deps.visible, deps.zoomRef.current, deps.reloadKey])
}

/**
 * 挂载一套批注会话。
 *
 * @param deps - React、翻译、fetch、iframe/缩放 ref 与页面上下文。
 */
export function useAnnotationSession(deps: AnnotationSessionDeps): AnnotationSessionState {
  const React = deps.React
  const [mode, setModeState] = React.useState<AnnotationMode>('region')
  const [items, setItems] = React.useState<Annotation[]>([])
  const [bubble, setBubble] = React.useState<Bubble | null>(null)
  const [error, setError] = React.useState('')
  const [sent, setSent] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const modeRef = React.useRef<AnnotationMode>(mode)
  modeRef.current = mode
  /** 发送是"一回合"：连点两次会发两条消息，用 ref 做同步闸门。 */
  const sendingRef = React.useRef<boolean>(false)

  const idsKey = deps.ids === null ? '' : `${deps.ids.projectId}/${deps.ids.page}`
  const api = deps.ids === null ? null : createAnnotationApi(deps.fetchImpl, deps.t, deps.ids)
  const sink: ActionSink = { items: setItems, bubble: setBubble, error: setError, sent: setSent, busy: setBusy }

  useListEffect(deps, api, idsKey, sink)
  useInteractionEffect(deps, api, idsKey, sink, modeRef)
  useCursorEffect(deps, mode, idsKey)
  useMarksEffect(deps, items, idsKey, setBubble)

  const setMode = (next: AnnotationMode): void => {
    setModeState(next)
    setBubble(null)
  }

  const send = (): void => {
    if (deps.dispatch === undefined || sendingRef.current) return
    const brief = renderAnnotationBrief({ pageTitle: deps.pageTitle, pageUrl: deps.pageUrl, items })
    if (brief === '') {
      setError(deps.t('web.annotate.sendEmpty'))
      return
    }
    sendingRef.current = true
    void sendBrief(deps.dispatch, brief, sink).finally(() => {
      sendingRef.current = false
    })
  }

  return {
    mode,
    setMode,
    items,
    bubble,
    setBubble,
    error,
    sent,
    busy,
    api,
    send,
    clear: () => {
      if (api !== null) void dropAll(api, items, sink)
    },
    saveNote: () => {
      if (api !== null && bubble !== null) void saveBubbleNote(api, bubble, sink)
    },
    dropBubble: () => {
      if (api !== null && bubble !== null) void dropItem(api, bubble.id, bubble, sink)
    },
  }
}
