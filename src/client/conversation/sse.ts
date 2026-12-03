/**
 * 对话流式帧解析（纯函数，无 React、无 DOM）。
 *
 * 帧格式由宿主 agent 决定：`event: delta|run|done|error` + `data: <json>`，
 * 块之间用空行分隔。这里只做"切块 + 取字段 + 归一"，不认识的事件名直接丢，
 * 保证宿主新增事件类型时界面不会崩。
 *
 * 单独成模块的原因与 `prefix.ts` 相同：它是我们自己写的逻辑，必须能被单测
 * 直接覆盖，且 `scripts/build.mjs` 会把它打成 Node ESM。
 */

import { normalizeDone, normalizeError, normalizeRunEvent, type StreamFrame } from '../../shared/chat-view.js'

/** 把一个块切成 `event` 与 `data` 行；没有 data 行说明不是对话帧。 */
function splitFrame(block: string): { event: string; dataLines: string[] } {
  const lines = block.split('\n')
  let event = 'message'
  const dataLines: string[] = []
  for (const line of lines) {
    if (line.startsWith('event:')) event = line.slice(6).trim()
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''))
  }
  return { event, dataLines }
}

/** JSON 解析失败返回 undefined（半包或坏帧），由调用方当"没有帧"处理。 */
function parsePayload(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** 按事件名把 payload 归一成视图；未知事件返回 null。 */
function mapEvent(event: string, payload: unknown): StreamFrame | null {
  if (event === 'delta') {
    const text = (payload as { text?: unknown } | null)?.text
    return typeof text === 'string' ? { kind: 'delta', text } : null
  }
  if (event === 'run') {
    const view = normalizeRunEvent(payload)
    return view === null ? null : { kind: 'run', event: view }
  }
  if (event === 'done') return normalizeDone(payload)
  if (event === 'error') return normalizeError(payload)
  return null
}

/** 解析一个 SSE 块；非对话事件返回 null。 */
export function decodeBlock(block: string): StreamFrame | null {
  const { event, dataLines } = splitFrame(block)
  if (dataLines.length === 0) return null
  const payload = parsePayload(dataLines.join('\n'))
  if (payload === undefined) return null
  return mapEvent(event, payload)
}

/**
 * 从缓冲区里取出完整帧。
 *
 * 一次 `read()` 可能切在块的中间，因此必须把不完整的尾部原样退回给调用方。
 *
 * @param buffer - 上次留下的残缺尾部 + 本次新读到的文本。
 * @returns `frames` 与仍需保留的 `rest`。
 */
export function feedSse(buffer: string): { frames: StreamFrame[]; rest: string } {
  const normalized = buffer.replace(/\r\n/g, '\n')
  const frames: StreamFrame[] = []
  let start = 0
  while (true) {
    const boundary = normalized.indexOf('\n\n', start)
    if (boundary === -1) break
    const block = normalized.slice(start, boundary)
    start = boundary + 2
    const frame = decodeBlock(block)
    if (frame !== null) frames.push(frame)
  }
  return { frames, rest: normalized.slice(start) }
}

/** 把 `done` 帧里的回合挂到列表末尾时去重：宿主有时会把同一回合重复下发。 */
export function appendTurn<T extends { id: string }>(turns: T[], turn: T): T[] {
  if (turn.id !== '' && turns.some(item => item.id === turn.id)) return turns
  return [...turns, turn]
}
