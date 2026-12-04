/**
 * 画布页内的保存桥（P29）：只观察，不改写。
 *
 * 为什么需要它：画布的自动保存是 iframe 里的 300ms 防抖，宿主既看不见、
 * 也没法等它。桥做三件最小的事 —— 登记防抖定时器（可在切换前立刻触发）、
 * 观察发往保存端点的请求（拿到 revision / 失败原因）、观察在飞请求（可等待）。
 *
 * 红线：不认识文档语义（不读 nodes / edges / 页面），不落盘，不改 vendor 源码；
 * 由构建层（`scripts/vendor-drawai/build-canvas.mjs`）注入，vendor 仍逐字节一致。
 */

import {
  CANVAS_SAVE_ENDPOINT,
  CANVAS_STATE,
  type CanvasFlushResult,
  type CanvasSaveStatus,
  emptyCanvasStatus,
} from '../shared/canvas-save.js'

/** 只登记"防抖级"定时器；轮询（3s）与其它长定时器一律直通，提前触发会改变语义。 */
const SHORT_TIMER_MAX_MS = 1000

/** flush 的轮询间隔与总期限。 */
const POLL_MS = 30
const FLUSH_DEADLINE_MS = 4000

/** 桥看到的响应面（浏览器里就是 `Response`，测试里可以更小）。 */
export interface BridgeResponse {
  clone?(): BridgeResponse
  json(): Promise<unknown>
}

/** 注入面：浏览器、测试各给一份，桥本身不碰全局。 */
export interface SaveBridgeEnv {
  endpoint?: string
  post(message: Record<string, unknown>): void
  fetchImpl(input: string, init?: Record<string, unknown>): Promise<BridgeResponse>
  setTimeout(handler: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
  now?(): number
}

/** 宿主能做的四件事：接管定时器、观察请求、等待落盘、读状态。 */
export interface SaveBridge {
  timeout(handler: () => void, ms: number): () => void
  fetch(input: string, init?: Record<string, unknown>): Promise<BridgeResponse>
  flush(): Promise<CanvasFlushResult>
  status(): CanvasSaveStatus
  target(): { path: string; projectId: string }
  setTarget(next: { path?: string; projectId?: string }): void
  dispose(): void
}

/** 一次防抖登记：`run` 立即执行，`cancel` 撤销。 */
interface TimerEntry {
  run: () => void
  cancel: () => void
}

/** 请求体只读这几项；其余字段原样透传。 */
function bodyOf(init: Record<string, unknown> | undefined): Record<string, unknown> {
  const raw = init?.body
  if (typeof raw !== 'string' || raw.length === 0) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    // 画布只发 JSON；解不开就当"不是画布的请求"，不猜字段。
    return {}
  }
}

/** 需要跟踪的动作：读写之外的 list / suggest / selection 不算保存，不该让状态跳来跳去。 */
function isSaveAction(action: string): boolean {
  return action === '' || action === 'read' || action === 'create' || action === 'revert'
}

/** 失败归因：vendor 只按这个字符串判冲突，桥也照此分流。 */
function kindOfFailure(message: string): CanvasSaveStatus['kind'] {
  return message.includes('revision conflict') ? 'conflict' : 'failed'
}

/**
 * 建桥。
 *
 * @param env - 注入的发送、网络、定时器与时钟。
 */
export function createSaveBridge(env: SaveBridgeEnv): SaveBridge {
  const endpoint = env.endpoint ?? CANVAS_SAVE_ENDPOINT
  const now = env.now ?? Date.now
  let state = emptyCanvasStatus()
  let path = ''
  let projectId = ''
  let lastError = ''
  let failures = 0
  const timers = new Map<symbol, TimerEntry>()
  const inflight = new Set<symbol>()

  const pending = (): boolean => timers.size > 0 || inflight.size > 0

  /** 状态一变就推给父页；父页自己节流，这里不攒批（少一层时序）。 */
  function publish(): void {
    state.pending = pending()
    env.post({ type: CANVAS_STATE, status: state })
  }

  function setKind(kind: CanvasSaveStatus['kind'], error = ''): void {
    state = { ...state, kind, error, at: now() }
    lastError = error
    publish()
  }

  /** 定时器：短定时器登记（可提前触发），其余直通。 */
  function timeout(handler: () => void, ms: number): () => void {
    if (!(ms >= 0) || ms > SHORT_TIMER_MAX_MS) {
      const handle = env.setTimeout(handler, ms)
      return () => env.clearTimeout(handle)
    }
    const key = Symbol('canvas-timer')
    const handle = env.setTimeout(() => {
      timers.delete(key)
      handler()
    }, ms)
    const entry: TimerEntry = {
      run: () => {
        env.clearTimeout(handle)
        handler()
      },
      cancel: () => {
        env.clearTimeout(handle)
        timers.delete(key)
      },
    }
    timers.set(key, entry)
    return () => entry.cancel()
  }

  /** 读回执和写回执共用：字段都在，缺的就当没有。 */
  function applyPayload(request: Record<string, unknown>, payload: Record<string, unknown> | null): void {
    const action = typeof request.action === 'string' ? request.action : ''
    if (payload === null) {
      setKind('failed', '画布保存回执不是 JSON')
      failures += 1
      return
    }
    const absolute = typeof payload.absolute === 'string' && payload.absolute.length > 0 ? payload.absolute : path
    const revision = typeof payload.revision === 'string' ? payload.revision : ''

    if (action === 'read') {
      path = absolute
      const exists = payload.exists === true
      state = {
        ...state,
        path,
        revision: exists ? revision : '',
        kind: exists ? 'idle' : 'unbound',
        error: '',
        at: now(),
      }
      publish()
      return
    }

    if (payload.ok === true) {
      if (absolute.length > 0) path = absolute
      state = { ...state, path, revision, kind: 'saved', error: '', at: now() }
      publish()
      return
    }

    const message = typeof payload.error === 'string' && payload.error.length > 0 ? payload.error : '保存被拒'
    failures += 1
    setKind(kindOfFailure(message), message)
  }

  /**
   * 响应只能读一次；有 `clone` 就复制一份看回执，没有就放弃观察（绝不吞掉 vendor 的 body）。
   *
   * 注意 `json()` 的失败是**异步**的：`try/catch` 抓不到，必须挂在 promise 上收口，
   * 否则一个坏回执会变成未处理的拒绝，把宿主那一整轮的保存状态卡在 `saving`。
   */
  function peek(response: BridgeResponse): Promise<unknown> {
    try {
      if (typeof response.clone !== 'function') return Promise.resolve(null)
      return Promise.resolve(response.clone().json()).catch(() => null)
    } catch {
      return Promise.resolve(null)
    }
  }

  /** 包装后的 fetch：只跟踪保存端点上的"保存类动作"，其余原样直通。 */
  function fetch(input: string, init?: Record<string, unknown>): Promise<BridgeResponse> {
    const url = String(input)
    const method = String(init?.method ?? 'GET').toUpperCase()
    if (!url.includes(endpoint) || method !== 'POST') return env.fetchImpl(input, init)

    const request = bodyOf(init)
    const action = typeof request.action === 'string' ? request.action : ''
    if (!isSaveAction(action)) return env.fetchImpl(input, init)

    // 新建在工程里时要落在工程目录：把工程 id 附在请求上（vendor 忽略未知字段，语义不变）。
    let nextInit = init
    if (action === 'create' && projectId.length > 0 && typeof request.projectId !== 'string') {
      nextInit = { ...init, body: JSON.stringify({ ...request, projectId }) }
    }

    if (action === '') {
      if (typeof request.path === 'string' && request.path.length > 0) path = request.path
      setKind('saving')
    }

    const ticket = Symbol('canvas-inflight')
    inflight.add(ticket)
    publish()
    const response = env.fetchImpl(input, nextInit)
    const wrapped = response.then(async payload => {
      applyPayload(action === '' ? { ...request, path } : request, (await peek(payload)) as Record<string, unknown> | null)
      return payload
    }, error => {
      const message = error instanceof Error ? error.message : String(error)
      failures += 1
      setKind('failed', message)
      throw error
    })
    // 用 then(onDone, onDone) 而不是 finally：后者会派生一个可能未处理的拒绝。
    void wrapped.then(() => { inflight.delete(ticket); publish() }, () => { inflight.delete(ticket); publish() })
    return wrapped
  }

  /** 等一个轮询间隔；用注入的定时器，测试里可换成真实短延时。 */
  function delay(ms: number): Promise<void> {
    return new Promise(resolve => { env.setTimeout(() => resolve(), ms) })
  }

  /** 立刻触发防抖保存，并等所有在飞请求落地。 */
  async function flush(): Promise<CanvasFlushResult> {
    const before = failures
    const started = now()
    const queued = [...timers.values()]
    timers.clear()
    for (const entry of queued) entry.run()
    while (now() - started < FLUSH_DEADLINE_MS) {
      if (timers.size === 0 && inflight.size === 0) {
        publish()
        // 上一轮就已经失败/冲突时也不能放行：那时 dirty 仍在 vendor 手里。
        if (failures > before || state.kind === 'failed' || state.kind === 'conflict') {
          return { ok: false, error: lastError.length > 0 ? lastError : '保存失败' }
        }
        return state.revision.length > 0 ? { ok: true, revision: state.revision } : { ok: true }
      }
      await delay(POLL_MS)
    }
    publish()
    return { ok: false, error: '保存未在期限内完成' }
  }

  return {
    timeout,
    fetch,
    flush,
    status: () => ({ ...state, pending: pending() }),
    target: () => ({ path, projectId }),
    setTarget: next => {
      if (typeof next.path === 'string') path = next.path
      if (typeof next.projectId === 'string') projectId = next.projectId
    },
    dispose: () => {
      for (const entry of timers.values()) entry.cancel()
      timers.clear()
      inflight.clear()
    },
  }
}

/**
 * 接页面生命周期：关窗/刷新前先落盘，隐藏时也落盘（切标签页不会被降频吃掉）。
 *
 * `beforeunload` 只在"还有没落盘的东西"时拦一下 —— 平时不打扰。
 */
export function attachSaveBridgeLifecycle(bridge: SaveBridge, target: {
  addEventListener(type: string, handler: (event: { preventDefault?: () => void }) => void): void
}): void {
  const save = (): void => { void bridge.flush() }
  target.addEventListener('pagehide', save)
  target.addEventListener('visibilitychange', () => {
    if (globalThis.document?.visibilityState === 'hidden') save()
  })
  target.addEventListener('beforeunload', event => {
    if (!bridge.status().pending) return
    event.preventDefault?.()
  })
}
