/**
 * Spawn the isolated Node runtime and run one REA CLI command.
 *
 * The child gets a minimal environment plus the configured Ghidra and JDK
 * locations; nothing is written to the user or machine environment. On
 * timeout or cancellation the whole process tree is terminated with
 * `taskkill /T`, with `child.kill()` as a fallback, and the slot is released
 * only after the child reports `close` (or a bounded grace expires).
 */

import { spawn } from 'node:child_process'

import { ERROR_CODES, ReaError, type JobResult } from '../shared/contract.js'
import { parseReaError, parseReaOutput } from '../shared/result.js'
import type { AnalysisRequest } from '../shared/commands.js'
import type { ReaConfig } from './config.js'
import type { JobOutcome } from './jobs.js'
import { acceptExitCode, buildReaCommandArgs } from './rea-adapter.js'

/** Bounds and cancellation for one child run. */
export interface ExecOptions {
  timeoutMs: number
  signal: AbortSignal
  maxOutputBytes: number
  /** Provider variables to merge into the child environment. */
  providerEnv?: Record<string, string>
}

/** Outcome of a finished child process. */
interface ProcessOutcome {
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  canceled: boolean
  spawnFailed: boolean
  truncated: boolean
}

const ENV_KEYS = [
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'ComSpec',
] as const

/** Cap retained stderr so a verbose failure cannot fill job history. */
const STDERR_TAIL_BYTES = 4_096

/** How long a killed tree may take to report `close` before the slot frees. */
const KILL_GRACE_MS = 5_000

/**
 * Build the child environment.
 *
 * @param config - resolved row config.
 * @param extra - provider variables resolved from the environment and
 *   `<dataDir>/providers.json`; they win over the row config defaults so the
 *   CLI path sees the same engines as the MCP path.
 * @returns a minimal environment with the isolated engine locations.
 */
export function childEnvironment(
  config: ReaConfig,
  extra: Record<string, string> = {},
): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of ENV_KEYS) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  env.GHIDRA_INSTALL_DIR = config.ghidraHome
  env.JAVA_HOME = config.javaHome
  return { ...env, ...extra }
}

/**
 * Run one analysis job through the isolated runtime.
 *
 * @param config - resolved row config.
 * @param request - the job request.
 * @param options - timeout, cancellation and byte cap.
 * @returns the normalized result and exit code.
 * @throws ReaError `TIMEOUT`, `CANCELED`, `SPAWN_FAILED` or `PROVIDER_ERROR`.
 */
export async function runReaJob(
  config: ReaConfig,
  request: AnalysisRequest,
  options: ExecOptions,
): Promise<JobOutcome> {
  const args = buildReaCommandArgs(request)
  const outcome = await runProcess(
    config.nodeExecutable,
    [config.reaScript, ...args],
    childEnvironment(config, options.providerEnv),
    options,
  )

  if (outcome.spawnFailed) {
    throw new ReaError(ERROR_CODES.SPAWN_FAILED, `cannot start the REA runtime: ${outcome.stderr}`, {
      nodeExecutable: config.nodeExecutable,
    })
  }
  if (outcome.timedOut) {
    throw new ReaError(ERROR_CODES.TIMEOUT, `analysis exceeded ${options.timeoutMs} ms`)
  }
  if (outcome.canceled) {
    throw new ReaError(ERROR_CODES.CANCELED, 'analysis canceled')
  }
  if (!acceptExitCode(request.kind, outcome.code)) {
    const reaError = parseReaError(outcome.stdout)
    if (reaError !== undefined) {
      // Prefer the rejection for the provider the caller asked for; "auto"
      // keeps the first (routing) rejection.
      const requested = reaError.requestedProviderId
      const rejection =
        requested === undefined
          ? reaError.rejections?.[0]
          : (reaError.rejections?.find(row => row.providerId === requested) ?? reaError.rejections?.[0])
      const reason = rejection?.reason
      const summary = reason === undefined ? reaError.message : `${reaError.message}: ${reason}`
      throw new ReaError(
        ERROR_CODES.PROVIDER_ERROR,
        `REA exited with code ${outcome.code ?? 'unknown'}: ${summary}`.slice(0, 800),
        {
          exitCode: outcome.code,
          ...(reaError.code === undefined ? {} : { reaCode: reaError.code }),
          ...(reaError.remediation === undefined ? {} : { remediation: reaError.remediation }),
          ...(reaError.requestedProviderId === undefined
            ? {}
            : { requestedProviderId: reaError.requestedProviderId }),
          ...(reaError.rejections === undefined ? {} : { rejections: reaError.rejections }),
        },
      )
    }
    throw new ReaError(
      ERROR_CODES.PROVIDER_ERROR,
      outcome.stderr.trim() || `REA exited with code ${outcome.code ?? 'unknown'}`,
      { exitCode: outcome.code },
    )
  }

  const parsed = parseReaOutput(outcome.stdout)
  const result: JobResult = {
    text: parsed.text,
    truncated: outcome.truncated,
    ...(parsed.provider === undefined ? {} : { provider: parsed.provider }),
  }
  return { result, exitCode: outcome.code }
}

function runProcess(
  executable: string,
  args: string[],
  env: Record<string, string>,
  options: ExecOptions,
): Promise<ProcessOutcome> {
  return new Promise(resolve => {
    let settled = false
    let stdout = ''
    let stderr = ''
    let stdoutBytes = 0
    let stderrBytes = 0
    let timedOut = false
    let canceled = false
    let spawnFailed = false
    let truncated = false
    let killFallback: ReturnType<typeof setTimeout> | undefined
    const stdoutDecoder = new TextDecoder()
    const stderrDecoder = new TextDecoder()

    const child = spawn(executable, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })

    const settle = (code: number | null): void => {
      if (settled) return
      settled = true
      // Flush a multi-byte character whose bytes straddled the last chunk.
      stdout += stdoutDecoder.decode()
      stderr += stderrDecoder.decode()
      clearTimeout(timer)
      if (killFallback !== undefined) clearTimeout(killFallback)
      options.signal.removeEventListener('abort', onAbort)
      resolve({
        code,
        stdout,
        stderr: stderr.slice(-STDERR_TAIL_BYTES),
        timedOut,
        canceled,
        spawnFailed,
        truncated,
      })
    }

    const killTree = (): void => {
      if (settled || child.pid === undefined || child.exitCode !== null) return
      try {
        const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        })
        killer.on('error', () => {
          try {
            child.kill()
          } catch {
            /* already gone */
          }
        })
        killer.on('close', (code: number | null) => {
          if (code !== 0) {
            try {
              child.kill()
            } catch {
              /* already gone */
            }
          }
        })
      } catch {
        try {
          child.kill()
        } catch {
          /* already gone */
        }
      }
      // A tree that never reports close must not hold the job slot forever.
      killFallback = setTimeout(() => settle(null), KILL_GRACE_MS)
      killFallback.unref?.()
    }

    const timer = setTimeout(() => {
      if (settled || child.exitCode !== null) return
      timedOut = true
      killTree()
    }, options.timeoutMs)
    timer.unref?.()

    const onAbort = (): void => {
      if (settled || child.exitCode !== null) return
      canceled = true
      killTree()
    }
    options.signal.addEventListener('abort', onAbort, { once: true })

    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length
      if (stdoutBytes <= options.maxOutputBytes) {
        stdout += stdoutDecoder.decode(chunk, { stream: true })
      } else {
        truncated = true
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      stderrBytes += chunk.length
      const text = stderrDecoder.decode(chunk, { stream: true })
      if (stderrBytes <= STDERR_TAIL_BYTES * 4) stderr += text
      else if (stderr.length < STDERR_TAIL_BYTES) stderr += text
      else stderr = (stderr + text).slice(-STDERR_TAIL_BYTES)
    })
    child.on('error', (error: Error) => {
      spawnFailed = true
      stderr = error.message
      settle(null)
    })
    child.on('close', (code: number | null) => {
      settle(code)
    })
  })
}
