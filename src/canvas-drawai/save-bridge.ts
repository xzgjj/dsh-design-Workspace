/**
 * 画布页内的保存桥（P29）：只观察，不改写。
 *
 * 为什么需要它：画布的自动保存是 iframe 里的 300ms 防抖，宿主既看不见、
 * 也没法等它。桥做三件最小的事 —— 登记防抖定时器（可在切换前立刻触发）、
 * 观察发往保存端点的请求（拿到 revision / 失败原因）、观察在飞请求（可等待）。
 *
 * 红线：不认识文档语义（不读 nodes / edges / 页面），不落盘，不改 vendor 源码；
 * 由构建层（`scripts/vendor-drawai/build-canvas.mjs`）注入，vendor 仍逐字节一致。
 *
 * 分层：状态归约在 `save-state.ts`，本文件只管定时器、请求包装与等落盘。
 */

import { CANVAS_SAVE_ENDPOINT, type CanvasFlushResult, type CanvasSaveStatus } from '../shared/canvas-save.js'
import { createSaveState, type SaveStateStore } from './save-state.js'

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

/** 定时器：短定时器登记（可提前触发），其余直通。 */
function makeTimeout(env: SaveBridgeEnv, timers: Map<symbol, TimerEntry>) {
  return function timeout(handler: () => void, ms: number): () => void {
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
}

interface FetchContext {
  env: SaveBridgeEnv
  endpoint: string
  store: SaveStateStore
  inflight: Set<symbol>
}

/**
 * 响应只能读一次；有 `clone` 就复制一份看回执，没有就放弃观察（绝不吞掉 vendor 的 body）。
 *
 * 注意 `json()` 的失败是**异步**的：`try/catch` 抓不到，必须挂在 promise 上收口，
 * 否则一个坏回执会变成未处理的拒绝，把宿主那一轮的保存状态卡在 `saving`。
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
function makeFetch(ctx: FetchContext) {
  const { env, endpoint, store, inflight } = ctx
  return function fetch(input: string, init?: Record<string, unknown>): Promise<BridgeResponse> {
    const url = String(input)
    const method = String(init?.method ?? 'GET').toUpperCase()
    if (!url.includes(endpoint) || method !== 'POST') return env.fetchImpl(input, init)

    const request = bodyOf(init)
    const action = typeof request.action === 'string' ? request.action : ''
    if (!isSaveAction(action)) return env.fetchImpl(input, init)

    // 新建在工程里时要落在工程目录：把工程 id 附在请求上（vendor 忽略未知字段，语义不变）。
    let nextInit = init
    if (action === 'create' && store.projectId().length > 0 && typeof request.projectId !== 'string') {
      nextInit = { ...init, body: JSON.stringify({ ...request, projectId: store.projectId() }) }
    }

    if (action === '') {
      if (typeof request.path === 'string' && request.path.length > 0) store.setPath(request.path)
      store.setKind('saving')
    }

    const ticket = Symbol('canvas-inflight')
    inflight.add(ticket)
    store.publish()
    const response = env.fetchImpl(input, nextInit)
    const wrapped = response.then(async payload => {
      store.applyPayload(action === '' ? { ...request, path: store.path() } : request, (await peek(payload)) as Record<string, unknown> | null)
      return payload
    }, error => {
      store.fail(error instanceof Error ? error.message : String(error))
      throw error
    })
    // 用 then(onDone, onDone) 而不是 finally：后者会派生一个可能未处理的拒绝。
    void wrapped.then(() => { inflight.delete(ticket); store.publish() }, () => { inflight.delete(ticket); store.publish() })
    return wrapped
  }
}

/** 立刻触发防抖保存，并等所有在飞请求落地。 */
function makeFlush(ctx: {
  env: SaveBridgeEnv
  store: SaveStateStore
  timers: Map<symbol, TimerEntry>
  inflight: Set<symbol>
  now: () => number
}) {
  const { env, store, timers, inflight, now } = ctx
  /** 等一个轮询间隔；用注入的定时器，测试里可换成真实短延时。 */
  const delay = (ms: number): Promise<void> => new Promise(resolve => { env.setTimeout(() => resolve(), ms) })

  return async function flush(): Promise<CanvasFlushResult> {
    const before = store.failures()
    const started = now()
    const queued = [...timers.values()]
    timers.clear()
    for (const entry of queued) entry.run()
    while (now() - started < FLUSH_DEADLINE_MS) {
      if (timers.size === 0 && inflight.size === 0) {
        store.publish()
        // 上一轮就已经失败/冲突时也不能放行：那时 dirty 仍在 vendor 手里。
        const kind = store.current().kind
        if (store.failures() > before || kind === 'failed' || kind === 'conflict') {
          return { ok: false, error: store.lastError().length > 0 ? store.lastError() : '保存失败' }
        }
        const revision = store.current().revision
        return revision.length > 0 ? { ok: true, revision } : { ok: true }
      }
      await delay(POLL_MS)
    }
    store.publish()
    return { ok: false, error: '保存未在期限内完成' }
  }
}

/**
 * 建桥。
 *
 * @param env - 注入的发送、网络、定时器与时钟。
 */
export function createSaveBridge(env: SaveBridgeEnv): SaveBridge {
  const endpoint = env.endpoint ?? CANVAS_SAVE_ENDPOINT
  const now = env.now ?? Date.now
  const timers = new Map<symbol, TimerEntry>()
  const inflight = new Set<symbol>()
  const store = createSaveState({
    post: message => env.post(message),
    now,
    pending: () => timers.size > 0 || inflight.size > 0,
  })
  const flush = makeFlush({ env, store, timers, inflight, now })

  return {
    timeout: makeTimeout(env, timers),
    fetch: makeFetch({ env, endpoint, store, inflight }),
    flush,
    status: () => store.snapshot(),
    target: () => ({ path: store.path(), projectId: store.projectId() }),
    setTarget: next => {
      if (typeof next.path === 'string') store.setPath(next.path)
      if (typeof next.projectId === 'string') store.setProjectId(next.projectId)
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
