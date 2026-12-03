/**
 * 追踪记录器（P13-2）：业务侧只调用 `span()` / `artifact()`，不关心落盘细节。
 *
 * 写入串行化，避免并发追加把 JSONL 行交错；任何写失败只累加计数，
 * 不上抛、不打断业务（追踪是旁路，不是主链路）。
 */

import { randomUUID } from 'node:crypto'

import { artifactAttrs, redactAttrs, type TraceAttrs, type TraceEvent, type TraceKind } from '../../shared/trace.js'
import type { TraceStore } from './store.js'

/** 一次动作的收尾入参。 */
export interface SpanEnd {
  status: 'ok' | 'error'
  durationMs: number
  attrs?: TraceAttrs
  error?: { code: string; message: string }
}

/** 动作句柄；只允许收尾一次。 */
export interface SpanHandle {
  readonly span: string
  end(outcome: SpanEnd): void
}

/** 记录器构造参数。 */
export interface RecorderOptions {
  enabled?: boolean
}

/** 旁路记录器：默认开启，可用配置关掉。 */
export class TraceRecorder {
  private readonly enabled: boolean
  private tail: Promise<void> = Promise.resolve()
  private failed = 0

  constructor(
    private readonly store: TraceStore,
    options: RecorderOptions = {},
  ) {
    this.enabled = options.enabled !== false
  }

  /** 写失败次数；健康检查与测试用。 */
  get failures(): number {
    return this.failed
  }

  /** 读路径与当前记录器共用同一目录。 */
  get storage(): TraceStore {
    return this.store
  }

  /** 等队列落盘；导出与测试用，避免"响应已回、日志仍在写"。 */
  async flush(): Promise<void> {
    await this.tail
  }

  /**
   * 开一个动作；返回的 `end()` 会补一条带耗时的收尾事件。
   *
   * @param input - 种类、动作名与已脱敏的属性。
   */
  span(input: { kind: TraceKind; name: string; attrs?: TraceAttrs; span?: string }): SpanHandle {
    const span = input.span ?? randomUUID()
    const startedAt = Date.now()
    this.write({
      id: randomUUID(), span, at: startedAt, kind: input.kind, name: input.name, status: 'start', attrs: input.attrs,
    })
    let closed = false
    return {
      span,
      end: outcome => {
        if (closed) return
        closed = true
        this.write({
          id: randomUUID(),
          span,
          at: Date.now(),
          kind: input.kind,
          name: input.name,
          status: outcome.status,
          durationMs: Math.max(0, outcome.durationMs),
          attrs: outcome.attrs === undefined ? input.attrs : { ...input.attrs, ...outcome.attrs },
          error: outcome.error,
        })
      },
    }
  }

  /** 一次性产物事件：不需要开始/结束两段。 */
  artifact(name: string, path: string, bytes: number | null, extra: Record<string, unknown> = {}): void {
    this.write({
      id: randomUUID(),
      span: randomUUID(),
      at: Date.now(),
      kind: 'artifact',
      name,
      status: 'ok',
      attrs: artifactAttrs(path, bytes, extra),
    })
  }

  /** 把事件排进串行队列；关闭或写失败都静默处理。 */
  private write(event: Omit<TraceEvent, 'id'> & { id: string }): void {
    if (!this.enabled) return
    this.tail = this.tail
      .then(() => this.store.append(event))
      .catch(() => {
        this.failed += 1
      })
  }
}

/** 属性脱敏的便捷出口，避免业务侧直接 import shared 细节。 */
export { redactAttrs }
