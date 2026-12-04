/**
 * 画布保存的状态归约（P31-C4）。
 *
 * 从 `save-bridge.ts` 抽出：只负责"收到一个事件后状态怎么变、什么时候推给父页"，
 * 不认识定时器、fetch 与响应体。这样状态机可以脱离浏览器单独测。
 */

import { CANVAS_STATE, emptyCanvasStatus, type CanvasSaveStatus } from '../shared/canvas-save.js'

/** 归约需要的外部能力：推送、时钟、在飞判定。 */
export interface SaveStateIo {
  post(message: Record<string, unknown>): void
  now(): number
  /** 是否还有未落盘的东西（定时器或请求）。 */
  pending(): boolean
}

/** 保存状态机：状态、路径、失败计数与最近错误都在这里。 */
export interface SaveStateStore {
  current(): CanvasSaveStatus
  /** 对外快照：带实时 `pending`。 */
  snapshot(): CanvasSaveStatus
  path(): string
  projectId(): string
  failures(): number
  lastError(): string
  setPath(next: string): void
  setProjectId(next: string): void
  /** 状态一变就推给父页；父页自己节流，这里不攒批（少一层时序）。 */
  publish(): void
  setKind(kind: CanvasSaveStatus['kind'], error?: string): void
  /** 一次回执：读回执与写回执共用，字段缺的就当没有。 */
  applyPayload(request: Record<string, unknown>, payload: Record<string, unknown> | null): void
  /** 请求失败：计数 + 归因，再推一次。 */
  fail(message: string): void
}

/** 失败归因：vendor 只按这个字符串判冲突，桥也照此分流。 */
function kindOfFailure(message: string): CanvasSaveStatus['kind'] {
  return message.includes('revision conflict') ? 'conflict' : 'failed'
}

/**
 * 建状态机。
 *
 * @param io - 推送、时钟与在飞判定。
 */
export function createSaveState(io: SaveStateIo): SaveStateStore {
  let state = emptyCanvasStatus()
  let path = ''
  let projectId = ''
  let lastError = ''
  let failures = 0

  const publish = (): void => {
    state.pending = io.pending()
    io.post({ type: CANVAS_STATE, status: state })
  }

  const setKind = (kind: CanvasSaveStatus['kind'], error = ''): void => {
    state = { ...state, kind, error, at: io.now() }
    lastError = error
    publish()
  }

  const applyPayload = (request: Record<string, unknown>, payload: Record<string, unknown> | null): void => {
    const action = typeof request.action === 'string' ? request.action : ''
    if (payload === null) {
      failures += 1
      setKind('failed', '画布保存回执不是 JSON')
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
        at: io.now(),
      }
      publish()
      return
    }

    if (payload.ok === true) {
      if (absolute.length > 0) path = absolute
      state = { ...state, path, revision, kind: 'saved', error: '', at: io.now() }
      publish()
      return
    }

    const message = typeof payload.error === 'string' && payload.error.length > 0 ? payload.error : '保存被拒'
    failures += 1
    setKind(kindOfFailure(message), message)
  }

  return {
    current: () => state,
    snapshot: () => ({ ...state, pending: io.pending() }),
    path: () => path,
    projectId: () => projectId,
    failures: () => failures,
    lastError: () => lastError,
    setPath: next => {
      path = next
    },
    setProjectId: next => {
      projectId = next
    },
    publish,
    setKind,
    applyPayload,
    fail: message => {
      failures += 1
      setKind(kindOfFailure(message), message)
    },
  }
}
