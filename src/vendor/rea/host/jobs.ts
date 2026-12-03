/**
 * Job registry for `/rea/api/jobs`.
 *
 * Live jobs stay in memory; terminal views are handed to an injected
 * {@link JobHistory}, which lets the 「最近任务」 tab survive a Host restart.
 * The history is loaded once, on the first read, so start-up never blocks on
 * disk. A job that was still running when the Host stopped cannot resume and is
 * reported as failed instead of silently disappearing.
 */

import { randomUUID } from 'node:crypto'

import {
  ERROR_CODES,
  ReaError,
  isTerminal,
  truncateText,
  type JobKind,
  type JobRequest,
  type JobResult,
  type JobState,
  type JobView,
} from '../shared/contract.js'
import type { JobHistory } from './jobs-store.js'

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
  /** Durable history; omitted keeps the registry process-local. */
  history?: JobHistory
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
 * All errors cross the boundary as {@link ReaError}. Reads await one history
 * load so the first page render already shows the previous session.
 */
export class JobManager {
  readonly #options: JobManagerOptions
  readonly #now: () => number
  readonly #createId: () => string
  readonly #historyLimit: number
  readonly #history: JobHistory | undefined
  readonly #jobs = new Map<string, JobRecord>()
  readonly #order: string[] = []
  #hydrated: Promise<void> | undefined

  constructor(options: JobManagerOptions) {
    this.#options = options
    this.#now = options.now ?? (() => Date.now())
    this.#createId = options.createId ?? (() => randomUUID())
    this.#historyLimit = options.historyLimit ?? DEFAULT_HISTORY
    this.#history = options.history
  }

  /** Number of jobs currently running. */
  get runningCount(): number {
    let count = 0
    for (const job of this.#jobs.values()) if (job.state === 'running') count += 1
    return count
  }

  /** All known jobs, newest first. */
  async list(): Promise<JobView[]> {
    await this.#hydrate()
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
  async get(id: string): Promise<JobView | undefined> {
    await this.#hydrate()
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
  async cancel(id: string): Promise<JobView> {
    await this.#hydrate()
    const job = this.#jobs.get(id)
    if (job === undefined) throw new ReaError(ERROR_CODES.JOB_NOT_FOUND, `unknown job ${id}`)
    if (job.state === 'running') {
      job.timeoutReason = 'canceled'
      job.state = 'canceled'
      job.finishedAt = this.#now()
      job.controller.abort()
      void this.#persist()
    }
    return toView(job)
  }

  /**
   * Load the persisted terminal views once.
   *
   * A row that was still `running` when the Host stopped cannot be resumed;
   * it is reported as failed so the tab shows what happened instead of a
   * phantom job. Rows already known to this process win, so a live job is
   * never overwritten by its older snapshot.
   */
  #hydrate(): Promise<void> {
    if (this.#history === undefined) return Promise.resolve()
    if (this.#hydrated !== undefined) return this.#hydrated
    this.#hydrated = this.#history
      .load()
      .then(loaded => {
        let changed = false
        // Saved newest-first; `#order` is oldest-first.
        for (const view of [...loaded].reverse()) {
          if (this.#jobs.has(view.id)) continue
          this.#jobs.set(view.id, recordFromView(view, this.#now()))
          this.#order.push(view.id)
          if (view.state !== 'running') continue
          changed = true
        }
        this.#prune()
        if (changed) void this.#persist()
      })
      .catch(() => undefined)
    return this.#hydrated
  }

  /**
   * Hand the terminal views to the durable history.
   *
   * Best effort: a disk failure never fails a job, and the in-memory list stays
   * complete for this process.
   */
  #persist(): Promise<void> {
    if (this.#history === undefined) return Promise.resolve()
    const terminal = [...this.#order]
      .reverse()
      .flatMap(id => {
        const job = this.#jobs.get(id)
        return job === undefined || job.state === 'running' ? [] : [toView(job)]
      })
      .slice(0, this.#historyLimit)
    return this.#history.save(terminal).catch(() => undefined)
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
      void this.#persist()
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

/**
 * Rebuild one record from a persisted view.
 *
 * @param view - validated history row.
 * @param now - clock for the interrupted job's end time.
 * @returns a record that `toView` renders back to the same shape.
 */
function recordFromView(view: JobView, now: number): JobRecord {
  const record: JobRecord = {
    id: view.id,
    kind: view.kind,
    state: view.state,
    createdAt: view.createdAt,
    controller: new AbortController(),
  }
  if (view.target !== undefined) record.target = view.target
  if (view.startedAt !== undefined) record.startedAt = view.startedAt
  if (isTerminal(view.state)) {
    if (view.finishedAt !== undefined) record.finishedAt = view.finishedAt
    if (view.exitCode !== undefined) record.exitCode = view.exitCode
    if (view.result !== undefined) record.result = view.result
    if (view.error !== undefined) record.error = view.error
    return record
  }
  record.state = 'failed'
  record.finishedAt = now
  record.error = {
    code: ERROR_CODES.INTERNAL,
    message: 'the Host restarted before this job finished',
  }
  return record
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
