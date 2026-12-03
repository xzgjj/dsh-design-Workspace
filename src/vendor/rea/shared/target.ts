/**
 * Target path validation and coarse classification.
 *
 * Pure functions only; the Host performs the filesystem checks that fill in
 * `exists` / `sizeBytes`.
 */

import type { TargetKind } from './contract.js'
import { ERROR_CODES, ReaError } from './contract.js'

const WINDOWS_ABSOLUTE = /^[A-Za-z]:[\\/]/
const NUL = '\u0000'

/**
 * Validate a user-supplied absolute target path.
 *
 * @param raw - the raw input.
 * @returns the trimmed path, unchanged otherwise.
 * @throws never - callers receive a reason string instead.
 */
export function validateTargetInput(raw: unknown): { ok: true; path: string } | { ok: false; reason: string } {
  if (typeof raw !== 'string') return { ok: false, reason: 'target must be a string' }
  const value = raw.trim()
  if (value === '') return { ok: false, reason: 'target is empty' }
  if (value.includes(NUL)) return { ok: false, reason: 'target contains a NUL byte' }
  if (!WINDOWS_ABSOLUTE.test(value)) {
    return {
      ok: false,
      reason: 'target must be an absolute drive-letter path (UNC/device paths are not accepted)',
    }
  }
  return { ok: true, path: value }
}

/**
 * Classify a target by extension. This only drives hints; analysis always
 * uses the provider's own detection.
 *
 * @param path - an absolute path.
 * @returns the coarse kind.
 */
export function detectTargetKind(path: string): TargetKind {
  const lower = path.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const ext = dot >= 0 ? lower.slice(dot) : ''
  switch (ext) {
    case '.apk':
    case '.aab':
      return 'apk'
    case '.exe':
    case '.dll':
    case '.sys':
    case '.so':
    case '.dylib':
    case '.elf':
    case '.bin':
      return 'binary'
    case '.asar':
      return 'javascript-bundle'
    case '.pcap':
    case '.pcapng':
    case '.saz':
    case '.har':
      return 'pcap'
    default:
      return 'unknown'
  }
}

/**
 * Build the `provider` argument for a REA CLI invocation.
 *
 * @param provider - the requested provider id, if any.
 * @returns `['--provider', id]` or an empty array.
 */
export function providerArgs(provider: string | undefined): string[] {
  if (provider === undefined || provider.trim() === '') return []
  if (!/^[a-z0-9_-]{1,32}$/i.test(provider)) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, `invalid provider id: ${provider}`)
  }
  return ['--provider', provider]
}
