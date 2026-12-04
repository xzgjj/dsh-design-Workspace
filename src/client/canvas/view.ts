/**
 * 画布工位（P19 建立，P29 改为"常驻外壳 + 保存闭环"）。
 *
 * 三条硬约束不变：
 * 1. 点开就是画布 —— 不做右栏 tab，不套说明文案，空态由画布自己给；
 * 2. 画布只占剩余空间 —— 顶栏压到 30px，其余高度全给 iframe；
 * 3. 保存位置直接填绝对路径 —— 不依赖宿主目录选择器。
 *
 * P29 新增的两件事：
 * - 宿主常驻在面板层（切页只隐藏，不卸载），切页不再有机会吃掉 300ms 防抖窗口；
 * - 换目标前先发 flush 握手，画布落盘成功才重建 iframe，失败就留在原地并给两个显式出口。
 *
 * 与 vendor 的边界：本文件不认识 nodes / edges / 页面，只消费 `shared/canvas-save` 的状态与消息。
 */

import {
  CANVAS_FLUSH,
  CANVAS_FLUSHED,
  CANVAS_SAVE_ENDPOINT,
  CANVAS_STATE,
  CANVAS_STATUS_ENDPOINT,
  blocksSwitch,
  canvasBadge,
  emptyCanvasStatus,
  readCanvasMessage,
  shortRevision,
  type CanvasFlushResult,
  type CanvasSaveStatus,
} from '../../shared/canvas-save.js'
import type { PanelStore } from '../store.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'

/** 画布页签的依赖。 */
export interface CanvasDeps {
  React: ReactApi
  t: Translate
  store: PanelStore
  fetchImpl?: FetchLike
}

/** 打开的目标：工程、显式路径、重载代数（只用于强制重建 iframe）。 */
export interface CanvasTarget {
  projectId: string | null
  path: string | null
  generation: number
}

/** 宿主侧的状态回执（`GET /canvas/drawai/status` 的 `data`）。 */
export interface CanvasStatView {
  exists: boolean
  revision: string
  bytes: number
  mtime: number
  updatedAt: string
  page: number
  canRevert: boolean
  absolute: string
}

/** 顶栏「保存位置」的读写地址：GET 读当前 root，POST `{dir}` 换目录。 */
const CANVAS_ROOT_ENDPOINT = '/des-design/api/canvas/drawai/root'

/** flush 的最长等待；大图（几十 MB）落盘可能超过 3 秒，留到 4 秒再如实报超时。 */
const FLUSH_TIMEOUT_MS = 4000

/**
 * 画布页"回执超时"：bundle 约 4.8MB，冷启动要给足时间；超过这个数还没收到 ready，
 * 就当这一页卡住了 —— 与其让用户对着"点了没反应"猜，不如直接把「重新载入」摆出来。
 */
const STALL_TIMEOUT_MS = 12000

/** 内置画布（Excalidraw）的 iframe 地址，保留给已有工程回看。 */
export function canvasSrc(projectId: string): string {
  return `/des-design/api/canvas/page?projectId=${encodeURIComponent(projectId)}`
}

/** 目标 → 画布页地址；`generation` 只是重载用的缓存前缀，不改变语义。 */
/** 画布 iframe 的 src；单测直接用它锁 target → URL 的对应关系。 */
export function canvasTargetSrc(target: CanvasTarget): string {
  const params: string[] = []
  if (target.projectId !== null) params.push(`projectId=${encodeURIComponent(target.projectId)}`)
  if (target.path !== null) params.push(`path=${encodeURIComponent(target.path)}`)
  if (target.generation > 0) params.push(`v=${String(target.generation)}`)
  const base = '/des-design/api/canvas/drawai/page'
  return params.length === 0 ? base : `${base}?${params.join('&')}`
}

/** 带工程就打开工程画布；不带工程就是空画布（可新建/打开）。 */
export function drawaiCanvasSrc(projectId: string | null): string {
  return canvasTargetSrc({ projectId, path: null, generation: 0 })
}

/** 读当前保存位置；读不到返回空串，让用户自己填。 */
async function fetchRoot(fetchImpl: FetchLike | undefined): Promise<string> {
  if (fetchImpl === undefined) return ''
  try {
    const response = await fetchImpl(CANVAS_ROOT_ENDPOINT, { cache: 'no-store' })
    const payload = await response.json() as { ok?: boolean; data?: { root?: string } }
    return payload.ok === true && typeof payload.data?.root === 'string' ? payload.data.root : ''
  } catch {
    return ''
  }
}

/** 换保存位置；成功回空串，失败回一句话错误（原样展示给用户）。 */
async function pushRoot(fetchImpl: FetchLike | undefined, dir: string): Promise<string> {
  if (dir.length === 0) return 'need-path'
  if (fetchImpl === undefined) return 'fail'
  try {
    const response = await fetchImpl(CANVAS_ROOT_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dir }),
    })
    const payload = await response.json() as { ok?: boolean; error?: { message?: string } }
    return payload.ok === true ? '' : (payload.error?.message ?? 'fail')
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** 保存徽标的人话时间：只到秒，顶栏放不下日期。 */
function clockOf(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return ''
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
}

/**
 * 构建画布宿主组件（面板层，常驻）。
 *
 * @param deps - React、翻译、状态仓与可选 fetch。
 */
export function createCanvasHost(deps: CanvasDeps): (props?: { visible?: boolean }) => unknown {
  const React = deps.React

  return function CanvasHost(props?: { visible?: boolean }): unknown {
    const visible = props?.visible !== false
    const snapshot = deps.store.get()
    const projectId = snapshot.selectedProject
    const [target, setTarget] = React.useState<CanvasTarget>({ projectId, path: null, generation: 0 })
    const [status, setStatus] = React.useState<CanvasSaveStatus>(emptyCanvasStatus())
    const [note, setNote] = React.useState('')
    const [confirm, setConfirm] = React.useState<{ error: string; next: string | null } | null>(null)
    const [whereOpen, setWhereOpen] = React.useState(false)
    const [where, setWhere] = React.useState('')
    const [details, setDetails] = React.useState<CanvasStatView | null>(null)
    const [stalled, setStalled] = React.useState(false)

    const frameRef = React.useRef<unknown>(null)
    const pendingRef = React.useRef<{ map: Map<string, (result: CanvasFlushResult) => void> }>({ map: new Map() })
    const readyRef = React.useRef<{ ready: boolean; seq: number; switching: boolean }>({ ready: false, seq: 0, switching: false })

    /** 发一次 flush；没有桥（旧 bundle）或没有 iframe 时不阻塞。 */
    const flush = (): Promise<CanvasFlushResult> => {
      const frame = frameRef.current as { contentWindow?: { postMessage?: (message: unknown, origin: string) => void } } | null
      const win = globalThis as unknown as { location?: { origin?: string } }
      const post = frame?.contentWindow?.postMessage?.bind(frame.contentWindow)
      // 收不到 `ready` 说明对面还是没装桥的旧 bundle：没有可比对的状态，放行而不是卡住。
      if (post === undefined || !readyRef.current.ready) {
        return Promise.resolve({ ok: true })
      }
      const id = `flush-${String(readyRef.current.seq += 1)}`
      const origin = win.location?.origin ?? ''
      return new Promise<CanvasFlushResult>(resolve => {
        let timer: unknown = null
        const finish = (result: CanvasFlushResult): void => {
          if (!pendingRef.current.map.has(id)) return
          pendingRef.current.map.delete(id)
          if (timer !== null) clearTimeout(timer as number)
          resolve(result)
        }
        pendingRef.current.map.set(id, finish)
        timer = setTimeout(() => { finish({ ok: false, error: deps.t('canvas.save.timeout') }) }, FLUSH_TIMEOUT_MS)
        post({ type: CANVAS_FLUSH, id }, origin)
      })
    }

    /**
     * 换掉 iframe 并回到"还没状态"：新 iframe 的桥要重新加载，没发 `ready` 之前
     * 不能拿旧 iframe 的 ready 去 flush（那会往一个还没起来的页面 postMessage 等 4 秒）。
     */
    const rebind = (next: { projectId: string | null; path: string | null }, bump: boolean): void => {
      readyRef.current.ready = false
      setStatus(emptyCanvasStatus())
      setTarget({ ...next, generation: bump ? target.generation + 1 : target.generation })
    }

    /** 换目标：能安全切走才重建；不能就留在原地，把原因摆出来。 */
    const switchTo = async (next: string | null): Promise<void> => {
      if (readyRef.current.switching) return
      readyRef.current.switching = true
      try {
        setConfirm(null)
        setNote('')
        const result = await flush()
        if (!result.ok) {
          setConfirm({ error: result.error ?? deps.t('canvas.switchBlockedNote'), next })
          return
        }
        rebind({ projectId: next, path: null }, false)
      } finally {
        readyRef.current.switching = false
      }
    }

    /** 消息通道：只收自己 iframe 发来、同源、白名单内的四种消息。 */
    React.useEffect(() => {
      const win = globalThis as unknown as {
        addEventListener?: (type: string, handler: (event: { source?: unknown; origin?: string; data?: unknown }) => void) => void
        removeEventListener?: (type: string, handler: (event: { source?: unknown; origin?: string; data?: unknown }) => void) => void
        location?: { origin?: string }
      }
      if (typeof win.addEventListener !== 'function') return undefined
      const handler = (event: { source?: unknown; origin?: string; data?: unknown }): void => {
        const frame = frameRef.current as { contentWindow?: unknown } | null
        if (frame === null || frame.contentWindow === undefined || event.source !== frame.contentWindow) return
        const message = readCanvasMessage(event.data, event.origin ?? '', win.location?.origin ?? '')
        if (message === null) return
        if (message.type === 'dsd:canvas/ready') {
          readyRef.current.ready = true
          setStalled(false)
          return
        }
        if (message.type === CANVAS_STATE) {
          setStatus(message.status)
          return
        }
        if (message.type === CANVAS_FLUSHED) {
          pendingRef.current.map.get(message.id)?.({
            ok: message.ok,
            ...(message.revision === undefined ? {} : { revision: message.revision }),
            ...(message.error === undefined ? {} : { error: message.error }),
          })
        }
      }
      win.addEventListener('message', handler)
      return () => {
        win.removeEventListener?.('message', handler)
        // 卸载时尽力冲一次：面板被停用时 iframe 也会一起销毁，不等回执。
        void flush()
      }
    }, [])

    // 工程变了：可见时才切换，隐藏时不动（切回来再按当时的工程打开）。
    React.useEffect(() => {
      if (!visible || projectId === target.projectId) return
      void switchTo(projectId)
    }, [visible, projectId, target.projectId])

    /**
     * 每一代 iframe 起一次计时：到点还没收到 `ready` 就摆出「重新载入」。
     *
     * 面板常驻，iframe 卡住不会自己报错；这一条是"点了没反应"唯一能被用户看见的出口，
     * 而且不猜原因 —— 只说"没回执"，让用户一键自愈。
     */
    React.useEffect(() => {
      setStalled(false)
      const timer = setTimeout(() => {
        setStalled(!readyRef.current.ready)
      }, STALL_TIMEOUT_MS)
      return () => clearTimeout(timer)
    }, [target.projectId, target.path, target.generation])

    const openWhere = async (): Promise<void> => {
      setWhereOpen(true)
      setWhere(await fetchRoot(deps.fetchImpl))
    }

    const applyWhere = async (): Promise<void> => {
      const failure = await pushRoot(deps.fetchImpl, where.trim())
      if (failure === 'need-path') {
        setNote(deps.t('canvas.whereNeedPath'))
        return
      }
      if (failure === 'fail') {
        setNote(deps.t('canvas.whereFail'))
        return
      }
      if (failure.length > 0) {
        setNote(failure)
        return
      }
      setWhereOpen(false)
      setNote(deps.t('canvas.whereDone'))
    }

    /** 重新载入：先落盘再重建；落不下就不重建，避免"看起来刷新成功、其实丢了刚画的"。 */
    const reload = async (): Promise<void> => {
      const result = await flush()
      if (!result.ok) {
        setNote(`${deps.t('canvas.reloadBlocked')}${result.error ?? ''}`)
        return
      }
      rebind({ projectId: target.projectId, path: target.path }, true)
    }

    /** 详情：向宿主核对磁盘现状（字节、时间、能不能回退），不看 iframe 的自述。 */
    const inspect = async (): Promise<void> => {
      if (deps.fetchImpl === undefined || status.path.length === 0) {
        setDetails(null)
        return
      }
      try {
        const response = await deps.fetchImpl(`${CANVAS_STATUS_ENDPOINT}?path=${encodeURIComponent(status.path)}`, { cache: 'no-store' })
        const payload = await response.json() as { ok?: boolean; data?: CanvasStatView }
        setDetails(payload.ok === true && payload.data !== undefined ? payload.data : null)
      } catch {
        setDetails(null)
      }
    }

    const revert = async (): Promise<void> => {
      if (deps.fetchImpl === undefined || status.path.length === 0) return
      const result = await flush()
      if (!result.ok) {
        setNote(deps.t('canvas.revertBlocked'))
        return
      }
      try {
        const response = await deps.fetchImpl(CANVAS_SAVE_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-drawai-save': '1' },
          body: JSON.stringify({ action: 'revert', path: status.path }),
        })
        const payload = await response.json() as { ok?: boolean; error?: string }
        if (payload.ok !== true) {
          setNote(`${deps.t('canvas.revertFailed')}${payload.error ?? ''}`)
          return
        }
        setNote(deps.t('canvas.reverted'))
        rebind({ projectId: target.projectId, path: target.path }, true)
      } catch (error) {
        setNote(`${deps.t('canvas.revertFailed')}${error instanceof Error ? error.message : String(error)}`)
      }
    }

    const badge = canvasBadge(status)
    const badgeText = deps.t(badge.key, { revision: shortRevision(status.revision), time: clockOf(status.at) })

    const statusRow = React.createElement('button', {
      type: 'button',
      className: 'dsd-canvas-badge',
      'data-tone': badge.tone,
      'data-testid': 'canvas-save-badge',
      title: status.path.length > 0 ? status.path : deps.t('canvas.save.unboundHint'),
      onClick: () => {
        const next = details === null
        setDetails(next ? { exists: false, revision: status.revision, bytes: 0, mtime: 0, updatedAt: '', page: 0, canRevert: false, absolute: status.path } : null)
        if (next) void inspect()
      },
    }, badgeText)

    const detailRow = details === null ? null : React.createElement('div', { className: 'dsd-canvas-inspect' },
      React.createElement('span', { className: 'dsd-canvas-path' }, details.absolute.length > 0 ? details.absolute : deps.t('canvas.save.unboundHint')),
      React.createElement('span', { className: 'dsd-canvas-meta' },
        `${deps.t('canvas.inspect.revision')} ${details.revision.length > 0 ? details.revision : '—'} · ${deps.t('canvas.inspect.bytes')} ${String(details.bytes)}`),
      React.createElement('button', {
        type: 'button',
        className: 'dsd-btn dsd-btn-quiet',
        disabled: !details.canRevert,
        onClick: () => void revert(),
      }, deps.t('canvas.revert')),
    )

    const whereRow = whereOpen
      ? React.createElement('div', { className: 'dsd-canvas-where' },
        React.createElement('input', {
          className: 'dsd-canvas-input',
          value: where,
          placeholder: deps.t('canvas.wherePlaceholder'),
          onChange: (event: { target: { value: string } }) => setWhere(event.target.value),
          onKeyDown: (event: { key?: string }) => {
            if (event.key === 'Enter') void applyWhere()
            if (event.key === 'Escape') {
              setWhereOpen(false)
              setNote('')
            }
          },
        }),
        React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: () => void applyWhere() },
          deps.t('canvas.whereApply')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => {
            setWhereOpen(false)
            setNote('')
          },
        }, deps.t('canvas.whereCancel')),
      )
      : null

    const confirmRow = confirm === null ? null : React.createElement('div', { className: 'dsd-canvas-confirm' },
      React.createElement('span', { className: 'dsd-canvas-note' },
        `${deps.t('canvas.switchBlocked')}${confirm.error}`),
      React.createElement('button', {
        type: 'button',
        className: 'dsd-btn dsd-btn-primary',
        onClick: () => {
          const next = confirm.next
          setConfirm(null)
          void switchTo(next)
        },
      }, deps.t('canvas.switchRetry')),
      React.createElement('button', {
        type: 'button',
        className: 'dsd-btn dsd-btn-quiet',
        onClick: () => {
          const next = confirm.next
          rebind({ projectId: next, path: null }, false)
          setConfirm(null)
        },
      }, deps.t('canvas.switchDiscard')),
    )

    return React.createElement('div', {
      className: 'dsd-canvas-stage',
      'data-visible': String(visible),
      'data-blocked': String(blocksSwitch(status)),
    },
      React.createElement('div', { className: 'dsd-canvas-bar' },
        statusRow,
        React.createElement('span', { className: 'dsd-canvas-bar-gap' }),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => void openWhere(),
          title: deps.t('canvas.whereHint'),
        }, deps.t('canvas.where')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => void reload(),
        }, deps.t('canvas.reload')),
      ),
      detailRow,
      whereRow,
      confirmRow,
      note.length === 0 ? null : React.createElement('p', { className: 'dsd-canvas-note' }, note),
      stalled
        ? React.createElement('div', { className: 'dsd-canvas-confirm', 'data-testid': 'canvas-stalled' },
          React.createElement('span', { className: 'dsd-canvas-note' }, deps.t('canvas.stalled')),
          React.createElement('button', {
            type: 'button',
            className: 'dsd-btn dsd-btn-primary',
            onClick: () => void reload(),
          }, deps.t('canvas.reload')),
        )
        : null,
      React.createElement('iframe', {
        key: `${target.projectId ?? 'new'}|${target.path ?? ''}|${String(target.generation)}`,
        ref: frameRef,
        className: 'dsd-canvas-frame',
        src: canvasTargetSrc(target),
        title: deps.t('canvas.title'),
        'data-testid': 'canvas-frame',
      }),
    )
  }
}
