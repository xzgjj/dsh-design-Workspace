/**
 * Shared analysis orchestration for the HTTP routes and the CLI.
 *
 * Both entry points previously repeated target validation, runtime probing and
 * the explicit-engine gate. Keeping the sequence here gives one error exit and
 * prevents the two paths from drifting. The module is stateless: callers inject
 * the runtime probe, target inspector and process runner.
 */

import { realpath, stat } from 'node:fs/promises'

import {
  ERROR_CODES,
  ReaError,
  type JobRequest,
  type RuntimeInfo,
  type TargetInfo,
} from '../shared/contract.js'
import { detectTargetKind, validateTargetInput } from '../shared/target.js'
import type { ReaConfig } from './config.js'
import { runReaJob, type ExecOptions } from './exec.js'
import type { JobOutcome } from './jobs.js'
import { buildReaCommandArgs } from './rea-adapter.js'

/** Native work that may outlive a dead network share. */
const STAT_TIMEOUT_MS = 5_000

/** Injected seams; production uses the defaults below. */
export interface PrepareDeps {
  runtime: () => Promise<RuntimeInfo>
  inspectTarget?: (path: string) => Promise<TargetInfo>
}

/** A request that passed target, argument and runtime checks. */
export interface PreparedJob {
  request: JobRequest
  runtime: RuntimeInfo
  target?: TargetInfo
}

/** Injected seams for a full CLI-style run. */
export interface RunDeps extends PrepareDeps {
  run?: (config: ReaConfig, request: JobRequest, options: ExecOptions) => Promise<JobOutcome>
}

/** Result of one prepared and executed analysis. */
export interface AnalysisRun {
  outcome: JobOutcome
  prepared: PreparedJob
  durationMs: number
}

/**
 * Validate one job before it is accepted or executed.
 *
 * Order matters: a bad target or selector is rejected before the runtime probe,
 * matching `POST /rea/api/jobs` so neither entry point accepts a job that will
 * fail later for a caller error.
 *
 * @param request - parsed job request.
 * @param deps - runtime probe and target inspector.
 * @returns the normalized request plus the probe result.
 * @throws ReaError with a stable code for the route or CLI to map.
 */
export async function prepareJob(request: JobRequest, deps: PrepareDeps): Promise<PreparedJob> {
  let normalized: JobRequest = request
  let target: TargetInfo | undefined

  if (request.kind !== 'doctor') {
    const checked = validateTargetInput(request.target)
    if (!checked.ok) throw new ReaError(ERROR_CODES.INVALID_TARGET, checked.reason)

    target = await (deps.inspectTarget ?? inspectTarget)(checked.path)
    if (!target.exists) {
      throw new ReaError(ERROR_CODES.TARGET_NOT_FOUND, `target not found or not a file: ${checked.path}`, {
        path: checked.path,
      })
    }
    if (target.isDirectory === true) {
      throw new ReaError(ERROR_CODES.TARGET_NOT_FILE, `target not found or not a file: ${checked.path}`, {
        path: checked.path,
      })
    }
    normalized = { ...request, target: target.path }
  }

  // Validate remaining arguments before accepting the job so a bad selector
  // is a 400, not a 202 followed by an asynchronous failure.
  buildReaCommandArgs(normalized)

  let runtime: RuntimeInfo
  try {
    runtime = await deps.runtime()
  } catch (error) {
    if (error instanceof ReaError) throw error
    throw new ReaError(
      ERROR_CODES.INTERNAL,
      `runtime probe failed: ${error instanceof Error ? error.message : String(error)}`,
      { phase: 'runtime-probe' },
    )
  }
  if (!runtime.nodeCompatible) {
    throw new ReaError(
      ERROR_CODES.NODE_INCOMPATIBLE,
      `unsupported Node runtime ${runtime.nodeVersion ?? '(missing)'} at ${runtime.nodePath}`,
      {
        nodePath: runtime.nodePath,
        nodeVersion: runtime.nodeVersion,
      },
    )
  }
  if (!runtime.reaInstalled) {
    throw new ReaError(ERROR_CODES.REA_NOT_INSTALLED, `REA script not found: ${runtime.reaScript}`, {
      reaScript: runtime.reaScript,
    })
  }
  // Only an explicit Ghidra request can be blocked here: the default provider
  // is chosen by REA, so a missing Ghidra install must not reject every job.
  if (normalized.provider === 'ghidra' && !runtime.ghidraPresent) {
    throw new ReaError(ERROR_CODES.ENGINE_MISSING, 'the requested Ghidra engine is not configured', {
      ghidraPath: runtime.ghidraPath,
    })
  }

  return target === undefined ? { request: normalized, runtime } : { request: normalized, runtime, target }
}

/**
 * Validate and run one analysis without the asynchronous job registry.
 *
 * Used by the CLI, where the process itself is the job lifetime.
 *
 * @param config - resolved runtime configuration.
 * @param request - parsed job request.
 * @param options - timeout, cancellation and output cap.
 * @param deps - runtime probe, target inspector and optional runner.
 * @returns the normalized result and elapsed time.
 * @throws ReaError from {@link prepareJob} or the process runner.
 */
export async function runAnalysis(
  config: ReaConfig,
  request: JobRequest,
  options: ExecOptions,
  deps: RunDeps,
): Promise<AnalysisRun> {
  const prepared = await prepareJob(request, deps)
  const started = Date.now()
  const outcome = await (deps.run ?? runReaJob)(config, prepared.request, options)
  return { outcome, prepared, durationMs: Date.now() - started }
}

/**
 * Resolve and stat one target exactly once.
 *
 * @param path - absolute candidate path.
 * @returns the resolved path and coarse kind.
 * @throws ReaError `INVALID_TARGET` when the path cannot be inspected for
 *   reasons other than absence.
 */
export async function inspectTarget(path: string): Promise<TargetInfo> {
  try {
    const resolved = await withTimeout(realpath(path), STAT_TIMEOUT_MS)
    const info = await withTimeout(stat(resolved), STAT_TIMEOUT_MS)
    return {
      path: resolved,
      exists: true,
      isDirectory: info.isDirectory(),
      sizeBytes: info.size,
      kind: detectTargetKind(resolved),
    }
  } catch (error) {
    const code = (error as { code?: unknown }).code
    if (code === 'ENOENT') return { path, exists: false, kind: detectTargetKind(path) }
    throw new ReaError(ERROR_CODES.INVALID_TARGET, `cannot inspect target: ${String(code ?? 'unknown error')}`, {
      path,
    })
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ReaError(ERROR_CODES.INVALID_TARGET, 'target inspection timed out')), ms)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
