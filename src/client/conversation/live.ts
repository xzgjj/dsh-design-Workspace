/**
 * 流式实时回合（live turn）：正文与过程行在同一帧里更新。
 *
 * 为什么单独成模块：首页与四个工位都吃同一条 SSE，只此一份投影，才不会出现
 * 「首页有思考行、工位只剩正文」这种各写一套的漂移。规则与 DeepSeek Harness 的
 * 过程链一致：`delta` 追加正文，`run` 交给 `applyActivity`，`done` 由宿主回合替换。
 *
 * 纯函数为主，只有 `useLiveClock` 依赖 React；计时器在无 `unref` 的浏览器里照常工作，
 * 在 Node 测试里 `unref` 掉，避免单测被 1s 心跳拖住不退出。
 */

import type { ActivityView, StreamFrame, TurnView } from '../../shared/chat-view.js'
import type { ReactApi, Translate } from '../types.js'
import { applyActivity, settleActivity, toolLabel } from './activity.js'

/** 运行阶段：只用于文案，不参与协议。 */
export type LivePhase = 'connecting' | 'thinking' | 'tool' | 'writing'

/** 实时回合：一回合结束前，界面只认这一份状态。 */
export interface LiveView {
  text: string
  rows: ActivityView[]
  /** 回合开始时刻（毫秒）；0 表示没有在跑。 */
  startedAt: number
  phase: LivePhase
}

/** 空闲态常量；只读，任何更新都返回新对象。 */
export const IDLE_LIVE: LiveView = { text: '', rows: [], startedAt: 0, phase: 'connecting' }

/**
 * 开始一回合。
 *
 * @param now - 当前毫秒时间。
 */
export function startLive(now: number): LiveView {
  return { text: '', rows: [], startedAt: now, phase: 'connecting' }
}

/** 由过程行推断阶段：最后一条运行中的行决定「在思考」还是「在跑工具」。 */
export function phaseOf(rows: ActivityView[], text: string): LivePhase {
  const running = [...rows].reverse().find(row => row.state === 'running')
  if (running !== undefined) return running.kind === 'tool' ? 'tool' : 'thinking'
  if (text !== '') return 'writing'
  return rows.length === 0 ? 'connecting' : 'thinking'
}

/**
 * 把一帧折进实时回合。
 *
 * `done` 与 `error` 不在这里处理：前者由宿主回合替换实时区，后者由调用方固化成
 * 部分回合，避免“先把正文清掉、再补一条错误”的旧毛病。
 *
 * @param live - 当前实时回合。
 * @param frame - SSE 帧。
 * @returns 新对象；入参不被修改。
 */
export function applyLive(live: LiveView, frame: StreamFrame): LiveView {
  if (frame.kind === 'delta') {
    const text = live.text + frame.text
    return { ...live, text, phase: phaseOf(live.rows, text) }
  }
  if (frame.kind === 'run') {
    const rows = applyActivity(live.rows, frame.event)
    return { ...live, rows, phase: phaseOf(rows, live.text) }
  }
  return live
}

/** 还活着但没有任何事件的兜底文案：让用户知道连接没断。 */
function labelOf(live: LiveView, t: Translate): string {
  if (live.phase !== 'tool') return t(`chat.live.${live.phase}`)
  const tool = [...live.rows].reverse().find(row => row.state === 'running' && row.kind === 'tool')
  return t('chat.live.tool', { tool: toolLabel(tool?.name ?? '') })
}

/**
 * 运行期单行提示：阶段 + 已耗时。
 *
 * 有它才有“没收到正文也没卡住”的证据：思考、等工具结果时每秒都在变。
 *
 * @param live - 实时回合。
 * @param now - 当前毫秒时间。
 * @param t - 翻译。
 */
export function liveHint(live: LiveView, now: number, t: Translate): string {
  if (live.startedAt === 0) return ''
  // 挂载时刻可能早于回合开始（计时器还没跳第一下），负值按 0 处理。
  const seconds = Math.max(0, Math.floor((now - live.startedAt) / 1000))
  return `${labelOf(live, t)} · ${t('chat.live.elapsed', { seconds })}`
}

/**
 * 把实时区固化成一条回合。
 *
 * 用于用户停止与出错：已经生成的部分必须留下，刷新后还能看到。
 *
 * @param live - 实时回合。
 * @param state - 结束状态。
 * @returns 空回合（没有正文也没有过程行）返回 null，不造空壳。
 */
export function liveTurnOf(live: LiveView, state: 'error' | 'interrupted'): TurnView | null {
  if (live.text === '' && live.rows.length === 0) return null
  return {
    id: `live-${live.startedAt}-${state}`,
    role: 'assistant',
    text: live.text,
    at: live.startedAt,
    model: null,
    context: [],
    trace: [],
    stats: null,
    activity: settleActivity(live.rows),
    state,
    reason: state === 'interrupted' ? 'aborted' : 'error',
    truncated: false,
  }
}

/**
 * 本地先落地的回合（用户消息、以及宿主没带回回合时的兜底正文）。
 *
 * @param role - 角色。
 * @param text - 正文。
 * @param at - 时间戳；缺省当前。
 */
export function pendingTurn(role: TurnView['role'], text: string, at = Date.now()): TurnView {
  return {
    id: `local-${role}-${at}-${Math.random().toString(36).slice(2, 7)}`,
    role,
    text,
    at,
    model: null,
    context: [],
    trace: [],
    stats: null,
    activity: [],
    state: 'ok',
    reason: null,
    truncated: false,
  }
}

/**
 * 运行期秒表：`running` 为真时每秒刷新一次。
 *
 * 只负责让 `liveHint` 有新的 `now`，不产生任何业务状态。
 *
 * @param React - 宿主注入的 React。
 * @param running - 是否还有回合在跑。
 * @returns 当前毫秒时间。
 */
export function useLiveClock(React: ReactApi, running: boolean): number {
  const [now, setNow] = React.useState(Date.now())
  React.useEffect(() => {
    if (!running) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000) as unknown as { unref?: () => void }
    // Node 单测里没有卸载钩子可用；unref 让心跳不阻塞进程退出，浏览器无此方法。
    timer.unref?.()
    return () => clearInterval(timer as unknown as ReturnType<typeof setInterval>)
  }, [running])
  return now
}
