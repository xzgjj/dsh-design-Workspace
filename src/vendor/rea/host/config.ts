/**
 * Row config resolution for the dsh-rea Host half.
 *
 * Defaults match the local engine layout (`D:\rea-engines`). Values come from
 * the bundle row's `config` mapping; the schema mirrors `docs/CONTRACT.md`.
 */

import { ERROR_CODES, ReaError } from '../shared/contract.js'
import { defaultDataDir } from './history.js'

/** Resolved configuration used by every Host component. */
export interface ReaConfig {
  engineRoot: string
  nodeExecutable: string
  reaScript: string
  ghidraHome: string
  javaHome: string
  mcpServerName: string
  jobTimeoutMs: number
  maxJobs: number
  maxOutputChars: number
  /** Directory for durable plugin state (conversation history). */
  dataDir: string
}

/** Defaults for a stock local install. */
export const DEFAULT_CONFIG: ReaConfig = {
  engineRoot: 'D:/rea-engines',
  nodeExecutable: 'D:/rea-engines/node-v22.23.5-win-x64/node.exe',
  reaScript: 'D:/dsh/vendor/rea-agents/node_modules/rea-agents/scripts/rea.mjs',
  ghidraHome: 'D:/rea-engines/ghidra_12.2_PUBLIC',
  javaHome: 'D:/rea-engines/jdk-25',
  mcpServerName: 'rea',
  jobTimeoutMs: 330_000,
  maxJobs: 2,
  maxOutputChars: 200_000,
  dataDir: defaultDataDir(),
}

const STRING_KEYS = [
  'engineRoot',
  'nodeExecutable',
  'reaScript',
  'ghidraHome',
  'javaHome',
  'mcpServerName',
  'dataDir',
] as const

const INTEGER_RULES = [
  { key: 'jobTimeoutMs', min: 1_000, max: 3_600_000 },
  { key: 'maxJobs', min: 1, max: 8 },
  { key: 'maxOutputChars', min: 1_000, max: 10_000_000 },
] as const

/**
 * Merge user config over defaults and validate every field.
 *
 * @param raw - the row's config mapping (may be absent).
 * @returns a complete, validated config.
 * @throws ReaError with `INVALID_REQUEST` when a field has the wrong type or
 * is outside its documented range.
 */
export function resolveConfig(raw: unknown): ReaConfig {
  if (raw === undefined || raw === null) return { ...DEFAULT_CONFIG }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'config must be a mapping')
  }
  const source = raw as Record<string, unknown>
  const out: ReaConfig = { ...DEFAULT_CONFIG }

  for (const key of STRING_KEYS) {
    const value = source[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || value.trim() === '') {
      throw new ReaError(ERROR_CODES.INVALID_REQUEST, `config.${key} must be a non-empty string`, { key })
    }
    out[key] = value
  }

  for (const rule of INTEGER_RULES) {
    const value = source[rule.key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isInteger(value) || value < rule.min || value > rule.max) {
      throw new ReaError(
        ERROR_CODES.INVALID_REQUEST,
        `config.${rule.key} must be an integer between ${rule.min} and ${rule.max}`,
        { key: rule.key, value },
      )
    }
    out[rule.key] = value as number
  }

  return out
}
