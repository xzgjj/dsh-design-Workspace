/**
 * 运行态计数：错误码、任务结果、恢复与 GC。
 *
 * 只累加计数与时间戳，不保存用户正文、模型输出或作品绝对路径（P5 R-05）。
 */

import type { RuntimeStatus } from '../shared/contract.js'

export interface Metrics {
 recordError(code: string): void
 recordJob(outcome: 'succeeded' | 'failed' | 'interrupted'): void
 recordRecovery(recovered: number): void
 recordGc(freedBytes: number): void
 snapshot(): RuntimeStatus
}

/** 创建内存计数器；进程重启即清零，属于设计内行为。 */
export function createMetrics(): Metrics {
 const errors: Record<string, number> = {}
 const jobs = { succeeded: 0, failed: 0, interrupted: 0 }
 const recovery = { lastAt: null as number | null, recovered: 0 }
 const gc = { lastRunAt: null as number | null, freedBytes: 0 }

 return {
  recordError(code) {
   const key = code === '' ? 'INTERNAL' : code
   errors[key] = (errors[key] ?? 0) + 1
  },
  recordJob(outcome) {
   jobs[outcome] += 1
  },
  recordRecovery(recovered) {
   recovery.lastAt = Date.now()
   recovery.recovered = recovered
  },
  recordGc(freedBytes) {
   gc.lastRunAt = Date.now()
   gc.freedBytes = freedBytes
  },
  snapshot() {
   return { queue: { running: 0, queued: 0 }, jobs: { ...jobs }, errors: { ...errors }, recovery: { ...recovery }, gc: { ...gc } }
  },
 }
}
