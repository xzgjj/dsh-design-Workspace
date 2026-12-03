/**
 * In-memory job registry for `/rea/api/jobs`.
 *
 * Jobs are deliberately process-local: the Host half keeps the last
 * `historyLimit` finished jobs for the workbench. A restart clears them.
 */

import { randomUUID } from 'node:crypto'

import {
  ERROR_CODES,
  ReaError,
  truncateText,
  type JobKind,
  type JobRequest,
  type JobResult,
  type JobState,
  type JobView,
} from '../shared/contract.js'

/** What a runner resolves with on a successful analysis. */
export interface JobOutcome {
  result: JobResult
  exitCode: number | null
}

/** Context a runner receives to honour timeout and cancellation. */
export interface JobRunContext {
  signal: AbortSignal
  timeoutMs: number
}

/** Injected analysis implementation. */
export type JobRunner = (request: JobRequest, context: JobRunContext) => Promise<JobOutcome>

/** Construction options for {@link JobManager}. */
export interface JobManagerOptions {
  timeoutMs: number
  maxJobs: number
  maxOutputChars: number
  historyLimit?: number
  run: JobRunner
  now?: () => number
  createId?: () => string
}

interface JobRecord {
  id: string
  kind: JobKind
  target?: string
  state: JobState
  createdAt: number
  startedAt?: number
  finishedAt?: number
  exitCode?: number | null
  result?: JobResult
  error?: JobView['error']
  controller: AbortController
  timeoutReason?: 'timeout' | 'canceled'
}

const DEFAULT_HISTORY = 20

/**
 * Starts, tracks, and cancels analysis jobs.
 *
 * Concurrency is bounded by `maxJobs`; every job is aborted at `timeoutMs`.
 * All errors cross the boundary as {@link ReaError}.
 */
export class JobManager {
  readonly #options: JobManagerOptions
  readonly #now: () => number
  readonly #createId: () => string
  readonly #historyLimit: number
  readonly #jobs = new Map<string, JobRecord>()
  readonly #order: string[] = []

  constructor(options: JobManagerOptions) {
    this.#options = options
    this.#now = options.now ?? (() => Date.now())
    this.#createId = options.createId ?? (() => randomUUID())
    this.#historyLimit = options.historyLimit ?? DEFAULT_HISTORY
  }

  /** Number of jobs currently running. */
  get runningCount(): number {
    let count = 0
    for (const job of this.#jobs.values()) if (job.state === 'running') count += 1
    return count
  }

  /** All known jobs, newest first. */
  list(): JobView[] {
    return [...this.#order].reverse().flatMap(id => {
      const job = this.#jobs.get(id)
      return job === undefined ? [] : [toView(job)]
    })
  }

  /**
   * Start one job.
   *
   * @param request - validated job request.
   * @returns the initial view; the runner resolves in the background.
   * @throws ReaError `JOB_LIMIT` when `maxJobs` are already running.
   */
  start(request: JobRequest): JobView {
    if (this.runningCount >= this.#options.maxJobs) {
      throw new ReaError(ERROR_CODES.JOB_LIMIT, `at most ${this.#options.maxJobs} jobs can run at once`)
    }
    const id = this.#createId()
    const job: JobRecord = {
      id,
      kind: request.kind,
      ...(request.target === undefined ? {} : { target: request.target }),
      state: 'running',
      createdAt: this.#now(),
      controller: new AbortController(),
    }
    this.#jobs.set(id, job)
    this.#order.push(id)
    this.#prune()

    void this.#execute(job, request)
    return toView(job)
  }

  /**
   * Look one job up.
   *
   * @param id - job id.
   * @returns the view or undefined.
   */
  get(id: string): JobView | undefined {
    const job = this.#jobs.get(id)
    return job === undefined ? undefined : toView(job)
  }

  /**
   * Cancel a running job. Finished jobs are returned unchanged.
   *
   * @param id - job id.
   * @returns the view after cancellation.
   * @throws ReaError `JOB_NOT_FOUND` for an unknown id.
   */
  cancel(id: string): JobView {
    const job = this.#jobs.get(id)
    if (job === undefined) throw new ReaError(ERROR_CODES.JOB_NOT_FOUND, `unknown job ${id}`)
    if (job.state === 'running') {
      job.timeoutReason = 'canceled'
      job.state = 'canceled'
      job.finishedAt = this.#now()
      job.controller.abort()
    }
    return toView(job)
  }

  async #execute(job: JobRecord, request: JobRequest): Promise<void> {
    job.startedAt = this.#now()
    const timer = setTimeout(() => {
      if (job.state !== 'running') return
      job.timeoutReason = 'timeout'
      job.controller.abort()
    }, this.#options.timeoutMs)
    timer.unref?.()

    try {
      const outcome = await this.#options.run(request, {
        signal: job.controller.signal,
        timeoutMs: this.#options.timeoutMs,
      })
      if (job.state !== 'running') return
      const kept = truncateText(outcome.result.text, this.#options.maxOutputChars)
      job.result = { ...outcome.result, text: kept.text, truncated: outcome.result.truncated || kept.truncated }
      job.exitCode = outcome.exitCode
      job.state = 'succeeded'
      job.finishedAt = this.#now()
    } catch (error) {
      if (job.state !== 'running') return
      job.finishedAt = this.#now()
      if (job.timeoutReason === 'timeout') {
        job.state = 'failed'
        job.error = {
          code: ERROR_CODES.TIMEOUT,
          message: `job exceeded ${this.#options.timeoutMs} ms`,
        }
      } else if (job.timeoutReason === 'canceled' || isCanceledError(error)) {
        job.state = 'canceled'
      } else if (error instanceof ReaError) {
        job.state = 'failed'
        job.error = error.toPayload()
      } else {
        job.state = 'failed'
        job.error = {
          code: ERROR_CODES.INTERNAL,
          message: error instanceof Error ? error.message : String(error),
        }
      }
    } finally {
      clearTimeout(timer)
      this.#prune()
    }
  }

  #prune(): void {
    let completed = 0
    for (const job of this.#jobs.values()) if (job.state !== 'running') completed += 1
    let excess = completed - this.#historyLimit
    if (excess <= 0) return
    for (let index = 0; index < this.#order.length && excess > 0; ) {
      const id = this.#order[index]
      if (id === undefined) return
      const job = this.#jobs.get(id)
      if (job !== undefined && job.state === 'running') {
        index += 1
        continue
      }
      this.#order.splice(index, 1)
      this.#jobs.delete(id)
      excess -= 1
    }
  }
}

function isCanceledError(error: unknown): boolean {
  return error instanceof ReaError && error.code === ERROR_CODES.CANCELED
}

function toView(job: JobRecord): JobView {
  const durationMs =
    job.startedAt === undefined
      ? undefined
      : (job.finishedAt ?? Date.now()) - job.startedAt
  return {
    id: job.id,
    kind: job.kind,
    ...(job.target === undefined ? {} : { target: job.target }),
    state: job.state,
    createdAt: job.createdAt,
    ...(job.startedAt === undefined ? {} : { startedAt: job.startedAt }),
    ...(job.finishedAt === undefined ? {} : { finishedAt: job.finishedAt }),
    ...(durationMs === undefined ? {} : { durationMs }),
    ...(job.exitCode === undefined ? {} : { exitCode: job.exitCode }),
    ...(job.result === undefined ? {} : { result: job.result }),
    ...(job.error === undefined ? {} : { error: job.error }),
  }
}
