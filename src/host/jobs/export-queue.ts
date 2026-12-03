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

export type ExportJobState = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface ExportJobView {
  id: string
  projectId: string
  state: ExportJobState
  enqueuedAt: number
  startedAt: number | null
  endedAt: number | null
  result: unknown
  error: string | null
}

interface ExportJob extends ExportJobView {
  controller?: AbortController
}

export interface ExportQueue {
  enqueue(projectId: string): ExportJobView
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

/**
 * 建队列。
 *
 * @param run - 真正执行导出的函数；抛错即任务 failed。
 * @param concurrency - 并发上限，默认 1。
 */
export function createExportQueue(run: (projectId: string, signal: AbortSignal) => Promise<unknown>, concurrency = 1): ExportQueue {
  const jobs = new Map<string, ExportJob>()
  const waiting: string[] = []
  let active = 0

  const pump = (): void => {
    while (active < concurrency && waiting.length > 0) {
      const id = waiting.shift() as string
      const job = jobs.get(id)
      if (job === undefined || job.state !== 'queued') continue
      const controller = new AbortController()
      job.controller = controller
      job.state = 'running'
      job.startedAt = Date.now()
      active += 1
      void (async () => {
        try {
          job.result = await run(job.projectId, controller.signal)
          job.state = controller.signal.aborted ? 'canceled' : 'done'
          job.error = controller.signal.aborted ? '已取消' : null
        } catch (error) {
          job.state = controller.signal.aborted ? 'canceled' : 'failed'
          job.error = error instanceof Error ? error.message : String(error)
        } finally {
          job.endedAt = Date.now()
          active -= 1
          pump()
        }
      })()
    }
  }

  return {
    enqueue(projectId) {
      const job: ExportJob = {
        id: `job-${randomUUID().replace(/-/g, '').slice(0, 12)}`,
        projectId,
        state: 'queued',
        enqueuedAt: Date.now(),
        startedAt: null,
        endedAt: null,
        result: null,
        error: null,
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
        job.state = 'canceled'
        job.endedAt = Date.now()
        job.error = '排队中已取消'
        const index = waiting.indexOf(id)
        if (index >= 0) waiting.splice(index, 1)
        return true
      }
      if (job.state === 'running') {
        job.controller?.abort()
        return true
      }
      return false
    },
    async idle() {
      while (active > 0 || waiting.length > 0) await new Promise(done => setTimeout(done, 10))
    },
  }
}
