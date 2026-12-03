/**
 * 异步导出队列（S5）：PPT 导出从"一次请求跑到底"改成"排队 + 轮询任务"。
 *
 * 约束：
 * - 并发默认 1（引擎是 CPU/磁盘密集型，并发只会互相拖慢）；
 * - 任务状态只有五种：queued / running / done / failed / canceled；
 * - 取消只对 queued 立即生效；running 交给执行侧的 signal；
 * - 队列在进程内，进程重启即丢；这是刻意选择 —— 导出结果是文件，重放成本低。
 */

import { randomUUID } from 'node:crypto'
import type { ExportJobState, ExportJobView } from '../../shared/jobs.js'

export type { ExportJobState, ExportJobView } from '../../shared/jobs.js'

interface ExportJob extends ExportJobView {
  controller?: AbortController
  /** 本次导出的目标目录；缺省走工程默认 exports。 */
  dest?: string
}

export interface ExportQueue {
  enqueue(projectId: string, dest?: string): ExportJobView
  get(id: string): ExportJobView | null
  list(projectId?: string): ExportJobView[]
  cancel(id: string): boolean
  /** 等所有任务落地（测试用，不暴露给路由）。 */
  idle(): Promise<void>
}

function viewOf(job: ExportJob): ExportJobView {
  return {
    id: job.id,
    projectId: job.projectId,
    state: job.state,
    enqueuedAt: job.enqueuedAt,
    startedAt: job.startedAt,
    endedAt: job.endedAt,
    result: job.result,
    error: job.error,
  }
}

/** 真正执行导出的函数；抛错即任务 failed。 */
type RunExport = (projectId: string, signal: AbortSignal, dest?: string) => Promise<unknown>

/** 把一个排队任务推进到 running 并跑完；`done` 负责归还并发额度。 */
function runJob(job: ExportJob, run: RunExport, done: () => void): void {
  const controller = new AbortController()
  job.controller = controller
  job.state = 'running'
  job.startedAt = Date.now()
  void (async () => {
    try {
      job.result = await run(job.projectId, controller.signal, job.dest)
      job.state = controller.signal.aborted ? 'canceled' : 'done'
      job.error = controller.signal.aborted ? '已取消' : null
    } catch (error) {
      job.state = controller.signal.aborted ? 'canceled' : 'failed'
      job.error = error instanceof Error ? error.message : String(error)
    } finally {
      job.endedAt = Date.now()
      done()
    }
  })()
}

/** 取消排队中的任务：移出等待队列并给终态。 */
function dropQueued(job: ExportJob, waiting: string[]): void {
  job.state = 'canceled'
  job.endedAt = Date.now()
  job.error = '排队中已取消'
  const index = waiting.indexOf(job.id)
  if (index >= 0) waiting.splice(index, 1)
}

/**
 * 建队列。
 *
 * @param run - 真正执行导出的函数；抛错即任务 failed。
 * @param concurrency - 并发上限，默认 1。
 */
export function createExportQueue(run: RunExport, concurrency = 1): ExportQueue {
  const jobs = new Map<string, ExportJob>()
  const waiting: string[] = []
  let active = 0

  const pump = (): void => {
    while (active < concurrency && waiting.length > 0) {
      const id = waiting.shift() as string
      const job = jobs.get(id)
      if (job === undefined || job.state !== 'queued') continue
      active += 1
      runJob(job, run, () => {
        active -= 1
        pump()
      })
    }
  }

  return {
    enqueue(projectId, dest) {
      const job: ExportJob = {
        id: `job-${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        projectId,
        state: 'queued',
        enqueuedAt: Date.now(),
        startedAt: null,
        endedAt: null,
        result: null,
        error: null,
        ...(dest === undefined ? {} : { dest }),
      }
      jobs.set(job.id, job)
      waiting.push(job.id)
      pump()
      return viewOf(job)
    },
    get(id) {
      const job = jobs.get(id)
      return job === undefined ? null : viewOf(job)
    },
    list(projectId) {
      return [...jobs.values()].filter(job => projectId === undefined || job.projectId === projectId).map(viewOf)
    },
    cancel(id) {
      const job = jobs.get(id)
      if (job === undefined) return false
      if (job.state === 'queued') {
        dropQueued(job, waiting)
        return true
      }
      if (job.state !== 'running') return false
      job.controller?.abort()
      return true
    },
    async idle() {
      while (active > 0 || waiting.length > 0) await new Promise(done => setTimeout(done, 10))
    },
  }
}
