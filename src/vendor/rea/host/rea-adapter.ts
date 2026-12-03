/**
 * REA CLI adapter boundary.
 *
 * Everything that knows the REA command line, its exit-code semantics, the
 * package layout, or the MCP subcommand lives here (plus the pure mapping in
 * `src/shared/commands.ts` and the output normalization in
 * `src/shared/result.ts`). Host services, the HTTP contract, and the
 * workbench UI never build CLI arguments or read REA-specific files, so a REA
 * release that changes flags or adds a command is adapted in this module only.
 *
 * Compatibility policy: docs/COMPAT.md.
 */

import { dirname, join } from 'node:path'

import { buildReaArgs, type AnalysisRequest } from '../shared/commands.js'
import type { JobKind } from '../shared/contract.js'

/** Bumped when the adapter's behavior or assumptions change. */
export const REA_ADAPTER_VERSION = 1

/** REA major versions this adapter is written and tested against. */
export const SUPPORTED_REA_MAJORS: readonly number[] = [7]

/** Subcommand that serves the MCP stdio endpoint. */
export const REA_MCP_SUBCOMMAND = 'mcp'

/** MCP protocol version the client handshake advertises. */
export const MCP_PROTOCOL_VERSION = '2024-11-05'

/**
 * Whether a REA version is inside the supported major range.
 *
 * @param version - `rea --version` text, or the package version.
 * @returns true when the major version is supported.
 */
export function isSupportedReaVersion(version: string | undefined): boolean {
  if (version === undefined || version === '') return false
  const major = Number.parseInt(version.split('.')[0] ?? '', 10)
  return Number.isInteger(major) && SUPPORTED_REA_MAJORS.includes(major)
}

/**
 * Build the CLI arguments for one analysis request.
 *
 * @param request - job request.
 * @returns arguments after the REA script path.
 */
export function buildReaCommandArgs(request: AnalysisRequest): string[] {
  return buildReaArgs(request)
}

/**
 * Whether a CLI exit code is an acceptable answer for the job kind.
 *
 * `rea doctor` exits 1 when the environment is not fully healthy; that JSON
 * report is the answer, not a command failure.
 *
 * @param kind - job kind.
 * @param code - child exit code.
 */
export function acceptExitCode(kind: JobKind, code: number | null): boolean {
  if (code === 0) return true
  return kind === 'doctor' && code === 1
}

/**
 * Read the installed REA version from the package beside the entry script.
 *
 * @param reaScript - absolute path of `scripts/rea.mjs`.
 * @param readText - text reader (injected for tests).
 * @returns the version, if the manifest exists and parses.
 */
export async function readReaVersion(
  reaScript: string,
  readText: (path: string) => Promise<string | undefined>,
): Promise<string | undefined> {
  const manifest = await readText(join(dirname(reaScript), '..', 'package.json'))
  if (manifest === undefined) return undefined
  try {
    const parsed: unknown = JSON.parse(manifest)
    if (typeof parsed === 'object' && parsed !== null) {
      const version = (parsed as { version?: unknown }).version
      if (typeof version === 'string') return version
    }
  } catch {
    return undefined
  }
  return undefined
}
