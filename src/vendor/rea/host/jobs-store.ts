/**
 * Durable job history for the 「最近任务」 tab.
 *
 * The registry in `jobs.ts` is process-local: a Host restart used to empty the
 * tab, so a finished analysis could not be reviewed afterwards. This store
 * keeps terminal views in one JSON file (`<dataDir>/jobs.json`) and hydrates
 * them on the next start. Running rows are kept as evidence too: `JobManager`
 * turns them into failed rows because a stopped process cannot resume a job.
 *
 * Storage follows `history.ts`: one file replaced atomically (`.tmp` + rename)
 * and every write serialized through one queue.
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

import { ERROR_CODES, JOB_STATES, isJobKind, type JobView, type ReaErrorCode } from '../shared/contract.js'

/** File format version; a different number is ignored rather than guessed. */
export const JOB_HISTORY_VERSION = 1

/**
 * Result text kept per job on disk. The live registry keeps the full
 * `maxOutputChars` (200k by default); twenty of those would make the history
 * file megabytes and rewrite it on every finish. The tab only needs enough to
 * recognise the run, so the file keeps a prefix and marks it truncated.
 */
export const JOB_HISTORY_TEXT_CHARS = 4_000

/** Reads and writes the job views the Manager keeps. */
export interface JobHistory {
  load(): Promise<JobView[]>
  save(jobs: readonly JobView[]): Promise<void>
}

interface StateFile {
  version: number
  jobs: unknown[]
}

/** JSON-file history keyed by `<dataDir>/jobs.json`. */
export class JobFileHistory implements JobHistory {
  readonly #file: string
  readonly #now: () => number
  #queue: Promise<unknown> = Promise.resolve()

  /**
   * @param file - absolute path of `jobs.json`.
   * @param now - clock used to name a quarantined corrupt file.
   */
  constructor(file: string, now: () => number = () => Date.now()) {
    this.#file = file
    this.#now = now
  }

  /**
   * Read the persisted views.
   *
   * A missing file is an empty history; a corrupt file is moved aside so the
   * next write starts clean instead of overwriting evidence in place.
   *
   * @returns validated views in the order they were written (newest first).
   */
  async load(): Promise<JobView[]> {
    let text: string
    try {
      text = await readFile(this.#file, 'utf8')
    } catch {
      return []
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      await this.#quarantine()
      return []
    }
    const file = parsed as Partial<StateFile> | null
    if (file === null || typeof file !== 'object' || file.version !== JOB_HISTORY_VERSION) return []
    const rows = Array.isArray(file.jobs) ? file.jobs : []
    return rows.flatMap(row => {
      const view = asJobView(row)
      return view === undefined ? [] : [view]
    })
  }

  /**
   * Replace the persisted history with the given views.
   *
   * @param jobs - views, newest first.
   */
  save(jobs: readonly JobView[]): Promise<void> {
    const run = this.#queue.then(async () => {
      const file: StateFile = { version: JOB_HISTORY_VERSION, jobs: jobs.map(toStored) }
      await mkdir(dirname(this.#file), { recursive: true })
      const tmp = `${this.#file}.tmp`
      await writeFile(tmp, JSON.stringify(file), 'utf8')
      await rename(tmp, this.#file)
    })
    this.#queue = run.catch(() => undefined)
    return run
  }

  async #quarantine(): Promise<void> {
    try {
      await rename(this.#file, `${this.#file}.corrupt-${this.#now()}`)
    } catch {
      // A file another process still holds stays where it is; the next save
      // replaces it atomically anyway.
    }
  }
}

/** Keep only the fields a later render needs; result text is bounded. */
function toStored(view: JobView): JobView {
  const result =
    view.result === undefined
      ? undefined
      : {
          ...view.result,
          text:
            view.result.text.length > JOB_HISTORY_TEXT_CHARS
              ? view.result.text.slice(0, JOB_HISTORY_TEXT_CHARS)
              : view.result.text,
          truncated: view.result.truncated || view.result.text.length > JOB_HISTORY_TEXT_CHARS,
        }
  return {
    id: view.id,
    kind: view.kind,
    ...(view.target === undefined ? {} : { target: view.target }),
    state: view.state,
    createdAt: view.createdAt,
    ...(view.startedAt === undefined ? {} : { startedAt: view.startedAt }),
    ...(view.finishedAt === undefined ? {} : { finishedAt: view.finishedAt }),
    ...(view.durationMs === undefined ? {} : { durationMs: view.durationMs }),
    ...(view.exitCode === undefined ? {} : { exitCode: view.exitCode }),
    ...(result === undefined ? {} : { result }),
    ...(view.error === undefined ? {} : { error: view.error }),
  }
}

/**
 * Validate one persisted row.
 *
 * @param raw - parsed JSON row.
 * @returns the view, or undefined when the row is unusable.
 */
function asJobView(raw: unknown): JobView | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const row = raw as Record<string, unknown>
  if (typeof row.id !== 'string' || row.id === '') return undefined
  if (!isJobKind(row.kind)) return undefined
  if (typeof row.createdAt !== 'number' || !Number.isFinite(row.createdAt)) return undefined
  if (typeof row.state !== 'string' || !(JOB_STATES as readonly string[]).includes(row.state)) return undefined
  const view: JobView = {
    id: row.id,
    kind: row.kind,
    state: row.state as JobView['state'],
    createdAt: row.createdAt,
  }
  if (typeof row.target === 'string') view.target = row.target
  if (typeof row.startedAt === 'number') view.startedAt = row.startedAt
  if (typeof row.finishedAt === 'number') view.finishedAt = row.finishedAt
  if (typeof row.durationMs === 'number') view.durationMs = row.durationMs
  if (row.exitCode === null || typeof row.exitCode === 'number') view.exitCode = row.exitCode
  const result = row.result
  if (typeof result === 'object' && result !== null) {
    const candidate = result as Record<string, unknown>
    if (typeof candidate.text === 'string') {
      view.result = {
        text:
          candidate.text.length > JOB_HISTORY_TEXT_CHARS
            ? candidate.text.slice(0, JOB_HISTORY_TEXT_CHARS)
            : candidate.text,
        truncated: candidate.truncated === true || candidate.text.length > JOB_HISTORY_TEXT_CHARS,
        ...(typeof candidate.provider === 'string' ? { provider: candidate.provider } : {}),
        ...(typeof candidate.meta === 'object' && candidate.meta !== null
          ? { meta: candidate.meta as Record<string, unknown> }
          : {}),
      }
    }
  }
  const error = row.error
  if (typeof error === 'object' && error !== null) {
    const candidate = error as Record<string, unknown>
    const known = Object.values(ERROR_CODES) as readonly string[]
    if (
      typeof candidate.code === 'string' &&
      known.includes(candidate.code) &&
      typeof candidate.message === 'string'
    ) {
      view.error = {
        code: candidate.code as ReaErrorCode,
        message: candidate.message,
        ...(typeof candidate.details === 'object' && candidate.details !== null
          ? { details: candidate.details as Record<string, unknown> }
          : {}),
      }
    }
  }
  return view
}
