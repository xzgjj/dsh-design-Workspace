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
 * 几何口径（与 `src/shared/annotations.ts` 一致）：坐标归一化到**文档**尺寸，
 * 不是视口尺寸；徽标直接画在 iframe 文档里，随页面滚动天然正确。
 * 交互弹窗留在父层，避免在页面内注入 React。
 *
 * 组件只依赖宿主注入的 React 与 fetch；DOM 交互全部在 effect 里，
 * 渲染期不做副作用。
 */

import type { Annotation, AnnotationListView, AnnotationMode } from '../../shared/annotations.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'

/** 判定"点选"的最大位移（px）；超过即视为拖拽框选。来源：N-45。 */
const POINT_TAP_PX = 4
/** 框选最小边长（px）；更小的抖动不算批注。来源：N-45。 */
const REGION_MIN_PX = 6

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

const API = '/des-design/api'

/** 从 tab 读工程与页面；缺一不可，缺了就不发批注请求。 */
function idsOf(props: PreviewTabProps): { projectId: string; page: string } | null {
  const projectId = props.tab.meta?.projectId
  const page = props.tab.meta?.page ?? 'page.html'
  if (typeof projectId !== 'string' || projectId === '') return null
  return { projectId, page: typeof page === 'string' ? page : 'page.html' }
}

/** 归一化到 0..1，并夹在边界内。 */
function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** 文档尺寸；读不到时退回视口尺寸，保证分母不为 0。 */
function docSizeOf(frame: HTMLIFrameElement): { width: number; height: number } {
  const doc = frame.contentDocument
  return {
    width: Math.max(1, doc?.documentElement.scrollWidth ?? frame.clientWidth),
    height: Math.max(1, doc?.documentElement.scrollHeight ?? frame.clientHeight),
  }
}

/** 把父窗口坐标换算成 iframe 文档内的归一化坐标（含滚动偏移）。 */
function toNormalized(frame: HTMLIFrameElement, clientX: number, clientY: number): { x: number; y: number } {
  const rect = frame.getBoundingClientRect()
  const view = frame.contentWindow
  const size = docSizeOf(frame)
  return {
    x: clamp01((clientX - rect.left + (view?.scrollX ?? 0)) / size.width),
    y: clamp01((clientY - rect.top + (view?.scrollY ?? 0)) / size.height),
  }
}

/** 落点上的可读上下文：命中的选择器与文本，供模型理解"批的是哪块"。 */
function contextAt(frame: HTMLIFrameElement, clientX: number, clientY: number): { selector?: string; text?: string } {
  const doc = frame.contentDocument
  if (doc === null) return {}
  const rect = frame.getBoundingClientRect()
  const element = doc.elementFromPoint(clientX - rect.left, clientY - rect.top)
  if (element === null) return {}
  const tag = element.tagName.toLowerCase()
  const id = element.id === '' ? '' : `#${element.id}`
  const cls = typeof element.className === 'string' && element.className.trim() !== ''
    ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}`
    : ''
  const text = element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 200) ?? ''
  return { selector: `${tag}${id}${cls}`.slice(0, 300), ...(text === '' ? {} : { text }) }
}

/** 一条批注的 DOM 样式；徽标可点，区域本身不拦截页面交互。 */
const MARK_BASE = [
  'position:absolute',
  'z-index:2147483645',
  'border:1px solid rgba(47,91,255,.55)',
  'background:rgba(47,91,255,.10)',
  'border-radius:3px',
  'pointer-events:none',
]
const BADGE_STYLE = [
  'position:absolute',
  'left:0',
  'top:0',
  'transform:translate(-50%,-50%)',
  'min-width:18px',
  'height:18px',
  'line-height:18px',
  'padding:0 4px',
  'border-radius:9px',
  'background:#2F5BFF',
  'color:#fff',
  'font:600 11px/18px system-ui,-apple-system,sans-serif',
  'text-align:center',
  'pointer-events:auto',
  'cursor:pointer',
  'box-shadow:0 1px 3px rgba(0,0,0,.25)',
]

/**
 * 把批注画进 iframe 文档：先清空旧标记再按文档像素定位。
 * 用像素而非百分比，因为 `position:absolute` 在无定位祖先时以初始包含块为参照，
 * 百分比会落在视口而不是长文档上。
 */
function drawMarks(frame: HTMLIFrameElement, items: Annotation[], onPick: (item: Annotation) => void): void {
  const doc = frame.contentDocument
  if (doc?.body == null) return
  for (const node of Array.from(doc.querySelectorAll('[data-dsd-mark]'))) node.remove()
  const size = docSizeOf(frame)
  for (const item of items) {
    const mark = doc.createElement('div')
    mark.setAttribute('data-dsd-mark', item.id)
    mark.setAttribute('data-mode', item.mode)
    const box = item.anchor.box
    const left = `${String(box.x * size.width)}px`
    const top = `${String(box.y * size.height)}px`
    const geometry = item.mode === 'region'
      ? [
        `left:${left}`,
        `top:${top}`,
        `width:${String(Math.max(1, box.w * size.width))}px`,
        `height:${String(Math.max(1, box.h * size.height))}px`,
      ]
      : [`left:${left}`, `top:${top}`, 'width:0px', 'height:0px']
    mark.style.cssText = [...MARK_BASE, ...geometry].join(';')
    mark.title = item.note === '' ? '' : item.note

    const badge = doc.createElement('span')
    badge.setAttribute('data-dsd-badge', String(item.seq))
    badge.style.cssText = BADGE_STYLE.join(';')
    badge.textContent = String(item.seq)
    // 点徽标 = 看/改这条批注；阻止冒泡，免得又落一个新点。
    const pick = (event: Event): void => {
      event.stopPropagation()
      event.preventDefault()
      onPick(item)
    }
    badge.addEventListener('click', pick)
    mark.appendChild(badge)
    doc.body.appendChild(mark)
  }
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
    const [mode, setMode] = React.useState<AnnotationMode>('region')
    const [items, setItems] = React.useState<Annotation[]>([])
    const [bubble, setBubble] = React.useState<{ id: string; note: string; seq: number } | null>(null)
    const [error, setError] = React.useState('')
    const frameRef = React.useRef<HTMLIFrameElement | null>(null)
    // 事件闭包读 ref，避免切模式时重绑监听。
    const modeRef = React.useRef<AnnotationMode>(mode)
    modeRef.current = mode

    // 列表：页签打开或页面切换时重读，不做轮询（批注只由本页产生）。
    React.useEffect(() => {
      if (ids === null) return
      let alive = true
      void deps.fetchImpl(`${API}/annotations?projectId=${encodeURIComponent(ids.projectId)}&page=${encodeURIComponent(ids.page)}`, { cache: 'no-store' })
        .then(async response => {
          const body = (await response.json()) as { ok: boolean; data?: AnnotationListView; error?: { message: string } }
          if (alive && body.ok && body.data !== undefined) setItems(body.data.items)
        })
        .catch(() => {
          if (alive) setError(deps.t('web.annotate.loadFailed'))
        })
      return () => {
        alive = false
      }
    }, [ids?.projectId, ids?.page])

    // 交互：事件挂在 iframe 内容上；iframe 尚未加载完时等 load 再绑。
    React.useEffect(() => {
      const frame = frameRef.current
      if (frame === null || ids === null) return
      let unbind: (() => void) | null = null

      const bind = (): void => {
        unbind?.()
        const doc = frame.contentDocument
        const win = frame.contentWindow
        if (doc === null || win === null) return

        let start: { x: number; y: number } | null = null
        let marquee: HTMLDivElement | null = null

        const clearMarquee = (): void => {
          marquee?.remove()
          marquee = null
        }

        const create = async (payload: { mode: AnnotationMode; box: { x: number; y: number; w: number; h: number }; selector?: string; text?: string }): Promise<void> => {
          try {
            const response = await deps.fetchImpl(`${API}/annotations`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                projectId: ids.projectId,
                page: ids.page,
                mode: payload.mode,
                anchor: {
                  box: payload.box,
                  ...(payload.selector === undefined ? {} : { selector: payload.selector }),
                  ...(payload.text === undefined ? {} : { text: payload.text }),
                },
                note: '',
              }),
            })
            const body = (await response.json()) as { ok: boolean; data?: Annotation; error?: { message: string } }
            if (!body.ok || body.data === undefined) {
              setError(body.error?.message ?? deps.t('web.annotate.createFailed'))
              return
            }
            const created = body.data
            setItems(current => [...current, created])
            setBubble({ id: created.id, note: '', seq: created.seq })
            setError('')
          } catch {
            setError(deps.t('web.annotate.createFailed'))
          }
        }

        const onDown = (event: MouseEvent): void => {
          if (event.button !== 0) return
          start = { x: event.clientX, y: event.clientY }
          clearMarquee()
          marquee = doc.createElement('div')
          marquee.setAttribute('data-dsd-marquee', '')
          marquee.style.cssText = [
            'position:fixed',
            'pointer-events:none',
            'border:1px dashed #2F5BFF',
            'background:rgba(47,91,255,.12)',
            'border-radius:2px',
            'z-index:2147483646',
            `left:${String(event.clientX)}px`,
            `top:${String(event.clientY)}px`,
            'width:0px',
            'height:0px',
          ].join(';')
          doc.body?.appendChild(marquee)
        }

        const onMove = (event: MouseEvent): void => {
          if (start === null || marquee === null) return
          // 点选模式不画框，避免"看着像框选却记了点"的歧义。
          if (modeRef.current === 'point') return
          const left = Math.min(start.x, event.clientX)
          const top = Math.min(start.y, event.clientY)
          marquee.style.left = `${String(left)}px`
          marquee.style.top = `${String(top)}px`
          marquee.style.width = `${String(Math.abs(event.clientX - start.x))}px`
          marquee.style.height = `${String(Math.abs(event.clientY - start.y))}px`
        }

        const onUp = (event: MouseEvent): void => {
          if (start === null) return
          const from = start
          start = null
          clearMarquee()
          const dx = event.clientX - from.x
          const dy = event.clientY - from.y
          const modeNow = modeRef.current

          // 点选模式：按一下就算一个点；框选模式：拖拽出矩形才算。
          if (modeNow === 'point' || (Math.abs(dx) <= POINT_TAP_PX && Math.abs(dy) <= POINT_TAP_PX)) {
            const point = toNormalized(frame, event.clientX, event.clientY)
            void create({ mode: 'point', box: { x: point.x, y: point.y, w: 0, h: 0 }, ...contextAt(frame, event.clientX, event.clientY) })
            return
          }
          if (Math.abs(dx) < REGION_MIN_PX || Math.abs(dy) < REGION_MIN_PX) return
          const a = toNormalized(frame, from.x, from.y)
          const b = toNormalized(frame, event.clientX, event.clientY)
          const box = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }
          void create({ mode: 'region', box, ...contextAt(frame, event.clientX, event.clientY) })
        }

        const onKey = (event: KeyboardEvent): void => {
          // Esc 取消当前拖拽，不产生批注。
          if (event.key === 'Escape') {
            start = null
            clearMarquee()
          }
        }

        doc.addEventListener('mousedown', onDown, true)
        doc.addEventListener('mousemove', onMove, true)
        doc.addEventListener('mouseup', onUp, true)
        doc.addEventListener('keydown', onKey, true)
        // 光标提示必须写在 iframe 文档里：跨文档不继承父窗口的 cursor。
        if (doc.body !== null) doc.body.style.cursor = modeRef.current === 'region' ? 'crosshair' : 'pointer'
        unbind = () => {
          doc.removeEventListener('mousedown', onDown, true)
          doc.removeEventListener('mousemove', onMove, true)
          doc.removeEventListener('mouseup', onUp, true)
          doc.removeEventListener('keydown', onKey, true)
          clearMarquee()
        }
      }

      const doc = frame.contentDocument
      if (doc !== null && doc.readyState === 'complete') bind()
      frame.addEventListener('load', bind)
      return () => {
        frame.removeEventListener('load', bind)
        unbind?.()
      }
    }, [ids?.projectId, ids?.page])

    // 切模式时更新页面内的光标提示（iframe 文档不继承父层样式）。
    React.useEffect(() => {
      const body = frameRef.current?.contentDocument?.body
      if (body !== null && body !== undefined) body.style.cursor = mode === 'region' ? 'crosshair' : 'pointer'
    }, [mode])

    // 徽标跟随 items 与页面尺寸重建；窗口缩放会改变文档宽度，故一并监听。
    React.useEffect(() => {
      const frame = frameRef.current
      if (frame === null || ids === null) return
      const paint = (): void => drawMarks(frame, items, item => setBubble({ id: item.id, note: item.note, seq: item.seq }))
      const win = frame.contentWindow
      paint()
      win?.addEventListener('resize', paint)
      return () => win?.removeEventListener('resize', paint)
    }, [items, ids?.projectId, ids?.page])

    const saveNote = async (): Promise<void> => {
      if (bubble === null || ids === null) return
      try {
        const response = await deps.fetchImpl(`${API}/annotations`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ projectId: ids.projectId, page: ids.page, id: bubble.id, note: bubble.note }),
        })
        const body = (await response.json()) as { ok: boolean; data?: Annotation; error?: { message: string } }
        if (!body.ok || body.data === undefined) {
          setError(body.error?.message ?? deps.t('web.annotate.saveFailed'))
          return
        }
        const saved = body.data
        setItems(current => current.map(item => (item.id === saved.id ? saved : item)))
        setBubble(null)
        setError('')
      } catch {
        setError(deps.t('web.annotate.saveFailed'))
      }
    }

    const removeItem = async (id: string): Promise<void> => {
      if (ids === null) return
      try {
        await deps.fetchImpl(`${API}/annotations?projectId=${encodeURIComponent(ids.projectId)}&page=${encodeURIComponent(ids.page)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        setItems(current => current.filter(item => item.id !== id))
        if (bubble?.id === id) setBubble(null)
        setError('')
      } catch {
        setError(deps.t('web.annotate.deleteFailed'))
      }
    }

    const modeButton = (value: AnnotationMode, label: string): unknown =>
      h('button', {
        type: 'button',
        key: value,
        className: 'dsd-anno-mode',
        'data-active': String(mode === value),
        title: label,
        'aria-pressed': String(mode === value),
        onClick: () => {
          setMode(value)
          setBubble(null)
        },
      }, label)

    const bubbleNode = bubble === null ? null : h('div', { className: 'dsd-anno-bubble', role: 'dialog' },
      h('span', { className: 'dsd-anno-bubble-title' }, `#${String(bubble.seq)} ${deps.t('web.annotate.addNote')}`),
      h('input', {
        className: 'dsd-anno-input',
        value: bubble.note,
        placeholder: deps.t('web.annotate.placeholder'),
        onChange: (event: unknown) => setBubble({ ...bubble, note: String((event as { target?: { value?: string } }).target?.value ?? '') }),
        onKeyDown: (event: Record<string, unknown>) => {
          if (event.key === 'Enter') void saveNote()
          if (event.key === 'Escape') setBubble(null)
        },
      }),
      h('button', { type: 'button', className: 'dsd-anno-confirm', title: deps.t('web.annotate.confirm'), onClick: () => void saveNote() }, '✓'),
      h('button', { type: 'button', className: 'dsd-anno-drop', title: deps.t('web.annotate.remove'), onClick: () => void removeItem(bubble.id) }, '×'),
    )

    const url = typeof props.tab.path === 'string' ? props.tab.path : ''
    return h('div', { className: 'dsd-web-preview', 'data-mode': mode },
      h('header', { className: 'dsd-web-bar' },
        h('span', { className: 'dsd-web-bar-title' }, deps.t('web.annotate.annotating')),
        h('span', { className: 'dsd-web-bar-url' }, url),
        h('div', { className: 'dsd-anno-modes', role: 'group', 'aria-label': deps.t('web.tab.title') },
          modeButton('region', deps.t('web.annotate.region')),
          modeButton('point', deps.t('web.annotate.point')),
        ),
        h('span', { className: 'dsd-anno-count' }, `${String(items.length)}`),
      ),
      error === '' ? null : h('p', { className: 'dsd-error', role: 'alert' }, error),
      h('div', { className: 'dsd-web-body' },
        h('iframe', { ref: frameRef, className: 'dsd-web-frame', src: url, title: props.tab.title, 'data-testid': 'web-frame' }),
      ),
      bubbleNode,
    )
  }
}

/** 供样式与测试复用：默认页面名。 */
export const DEFAULT_PAGE = 'page.html'

/** 供测试：把父窗口坐标换算成归一化坐标的边界行为。 */
export function normalizeBox(rect: { left: number; top: number; width: number; height: number }, from: { x: number; y: number }, to: { x: number; y: number }, scroll: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number; w: number; h: number } {
  const norm = (value: number, origin: number, size: number, offset: number): number => clamp01((value - origin + offset) / Math.max(1, size))
  const a = { x: norm(from.x, rect.left, rect.width, scroll.x), y: norm(from.y, rect.top, rect.height, scroll.y) }
  const b = { x: norm(to.x, rect.left, rect.width, scroll.x), y: norm(to.y, rect.top, rect.height, scroll.y) }
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }
}
