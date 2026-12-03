/**
 * 右侧浏览器页签（P7）：同源 iframe + 批注。
 *
 * 交互按用户截图收敛成两条明确模式，不做"一个手势猜两种意图"：
 * - `region`（框选）：按下拖拽出一块矩形，松手立刻记一条；
 * - `point`（点选）：按下到松手位移不超过 `POINT_TAP_PX`，算一次点选，立刻记一条。
 *
 * "批注一次就自动记录一点"：落手即 POST，不等用户写完说明。
 * 落点先成为一条带序号的批注；底部气泡里的"添加注释"只补写 note（PATCH），
 * 编号与坐标不再变，避免徽标跳位。
 *
 * 几何口径见 `anno-geometry.ts`，绘制见 `anno-marks.ts`，手势见
 * `anno-interaction.ts`，请求见 `anno-api.ts`；本文件只做状态编排与拼装。
 * 渲染期不做副作用，DOM 交互全部在 effect 里；四个 effect 各自独立，
 * 免得一个函数同时管列表、手势、光标与徽标。
 */

import type { Annotation, AnnotationMode } from '../../shared/annotations.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'
import { createAnnotationApi, type AnnotationApi, type CreateInput } from './anno-api.js'
import { idsOf } from './anno-geometry.js'
import { bindAnnotationInteraction } from './anno-interaction.js'
import { drawMarks } from './anno-marks.js'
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
}

/** 气泡状态：编号锁定，只改文案。 */
type Bubble = { id: string; note: string; seq: number }

/** 组件内的状态出口；集中成对象，避免每个回调各抓四个 setter。 */
interface Sink {
  items: (next: Annotation[] | ((current: Annotation[]) => Annotation[])) => void
  bubble: (next: Bubble | null) => void
  error: (text: string) => void
}

interface AnnotationIds {
  projectId: string
  page: string
}

/** 落一点：成功后立刻显示气泡，失败只报文案不改列表。 */
async function createAndReveal(api: AnnotationApi, input: CreateInput, sink: Sink): Promise<void> {
  const made = await api.create(input)
  const item = made.item
  if (item === undefined) {
    sink.error(made.error ?? '')
    return
  }
  sink.items(current => [...current, item])
  sink.bubble({ id: item.id, note: '', seq: item.seq })
  sink.error('')
}

/** 补写注释：PATCH 后按 id 替换那一条，序号不变。 */
async function saveBubble(api: AnnotationApi, bubble: Bubble, sink: Sink): Promise<void> {
  const made = await api.save(bubble.id, bubble.note)
  const item = made.item
  if (item === undefined) {
    sink.error(made.error ?? '')
    return
  }
  sink.items(current => current.map(row => (row.id === item.id ? item : row)))
  sink.bubble(null)
  sink.error('')
}

/** 删除一条：气泡若正指着它，一并关掉。 */
async function dropItem(api: AnnotationApi, id: string, bubble: Bubble | null, sink: Sink): Promise<void> {
  const made = await api.remove(id)
  if (made.error !== undefined) {
    sink.error(made.error)
    return
  }
  sink.items(current => current.filter(row => row.id !== id))
  if (bubble?.id === id) sink.bubble(null)
  sink.error('')
}

/** 列表：页签打开或页面切换时重读，不做轮询（批注只由本页产生）。 */
function useListEffect(deps: PreviewTabDeps, ids: AnnotationIds | null, idsKey: string, sink: Sink): void {
  deps.React.useEffect(() => {
    if (ids === null) return undefined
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
function useInteractionEffect(deps: PreviewTabDeps, frameRef: { current: HTMLIFrameElement | null }, api: AnnotationApi | null, idsKey: string, sink: Sink, modeRef: { current: AnnotationMode }): void {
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

/**
 * 创建右侧浏览器页签组件。
 *
 * @param deps - React、翻译与宿主 fetch。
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
    const frameRef = React.useRef<HTMLIFrameElement | null>(null)
    // 事件闭包读 ref，避免切模式时重绑监听。
    const modeRef = React.useRef<AnnotationMode>(mode)
    modeRef.current = mode
    const sink: Sink = { items: setItems, bubble: setBubble, error: setError }
    const api = ids === null ? null : createAnnotationApi(deps.fetchImpl, deps.t, ids)

    useListEffect(deps, ids, idsKey, sink)
    useInteractionEffect(deps, frameRef, api, idsKey, sink, modeRef)
    useCursorEffect(deps, mode, frameRef)
    useMarksEffect(deps, frameRef, items, ids, idsKey, setBubble)

    const url = typeof props.tab.path === 'string' ? props.tab.path : ''
    const bar = renderBar({
      h, t: deps.t, mode, count: items.length, url, title: props.tab.title,
      onMode: value => {
        setMode(value)
        setBubble(null)
      },
    })
    const bubbleNode = bubble === null || api === null
      ? null
      : renderBubble({
        h,
        t: deps.t,
        state: bubble,
        onNote: note => setBubble({ ...bubble, note }),
        onSave: () => void saveBubble(api, bubble, sink),
        onDrop: () => void dropItem(api, bubble.id, bubble, sink),
        onClose: () => setBubble(null),
      })

    return h('div', { className: 'dsd-web-preview', 'data-mode': mode },
      bar,
      error === '' ? null : h('p', { className: 'dsd-error', role: 'alert' }, error),
      h('div', { className: 'dsd-web-body' },
        h('iframe', { ref: frameRef, className: 'dsd-web-frame', src: url, title: props.tab.title, 'data-testid': 'web-frame' }),
      ),
      bubbleNode,
    )
  }
}

export { DEFAULT_PAGE, normalizeBox, POINT_TAP_PX, REGION_MIN_PX } from './anno-geometry.js'
