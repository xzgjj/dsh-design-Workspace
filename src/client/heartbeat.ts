/**
 * 启停心跳（N-06）。
 *
 * 实测约束：插件停用后入口必须在 3 s 内消失，所以周期取 1.5 s、
 * **连续 2 次失败**才卸载——单次失败只当作抖动，避免 Host 重启时闪烁。
 * 启用方向对称：连续 2 次成功才挂回。
 *
 * 状态放在一个可变对象里，读写函数都在模块级，便于单测与复杂度控制。
 */

/** 心跳周期；出处 `NUMBERS.md` N-06。 */
const HEARTBEAT_INTERVAL_MS = 1500

export interface HeartbeatTimers {
  set(callback: () => void, ms: number): unknown
  clear(handle: unknown): void
}

export interface HeartbeatOptions {
  probe: () => Promise<boolean>
  intervalMs?: number
  failuresToOffline?: number
  successesToOnline?: number
  onOnline: () => void
  onOffline: () => void
  timers?: HeartbeatTimers
}

export interface Heartbeat {
  start(): void
  stop(): void
  tick(): Promise<void>
  isOnline(): boolean
}

interface BeatState {
  options: HeartbeatOptions
  timers: HeartbeatTimers
  intervalMs: number
  failuresToOffline: number
  successesToOnline: number
  online: boolean
  failures: number
  successes: number
  inFlight: boolean
  handle: unknown
}

const DEFAULT_TIMERS: HeartbeatTimers = {
  set: (callback, ms) => setInterval(callback, ms),
  clear: handle => clearInterval(handle as ReturnType<typeof setInterval>),
}

function recordSuccess(state: BeatState): void {
  state.failures = 0
  if (state.online) return
  state.successes += 1
  if (state.successes < state.successesToOnline) return
  state.successes = 0
  state.online = true
  state.options.onOnline()
}

function recordFailure(state: BeatState): void {
  state.successes = 0
  if (!state.online) return
  state.failures += 1
  if (state.failures < state.failuresToOffline) return
  state.failures = 0
  state.online = false
  state.options.onOffline()
}

async function tick(state: BeatState): Promise<void> {
  if (state.inFlight) return
  state.inFlight = true
  try {
    const ok = await state.options.probe()
    if (ok) recordSuccess(state)
    else recordFailure(state)
  } catch {
    // 探测本身失败与"接口不可达"等价，按失败计数，不额外抛。
    recordFailure(state)
  } finally {
    state.inFlight = false
  }
}

function start(state: BeatState): void {
  if (state.handle !== null) return
  state.handle = state.timers.set(() => {
    void tick(state)
  }, state.intervalMs)
}

function stop(state: BeatState): void {
  if (state.handle === null) return
  state.timers.clear(state.handle)
  state.handle = null
}

/**
 * 创建心跳控制器。
 *
 * @param options - 探测函数、阈值与回调；计时器可注入，便于单测。
 */
export function createHeartbeat(options: HeartbeatOptions): Heartbeat {
  const state: BeatState = {
    options,
    timers: options.timers ?? DEFAULT_TIMERS,
    intervalMs: options.intervalMs ?? HEARTBEAT_INTERVAL_MS,
    failuresToOffline: options.failuresToOffline ?? 2,
    successesToOnline: options.successesToOnline ?? 2,
    online: true,
    failures: 0,
    successes: 0,
    inFlight: false,
    handle: null,
  }
  return {
    start: () => start(state),
    stop: () => stop(state),
    tick: () => tick(state),
    isOnline: () => state.online,
  }
}
