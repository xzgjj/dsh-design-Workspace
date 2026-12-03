/**
 * Build the REA CLI argument list for one job.
 *
 * Commands follow `docs/getting-started/cli.md` upstream:
 *   rea <command> <target> [selector] [--provider id] --json
 */

import { ERROR_CODES, ReaError, type JobKind } from './contract.js'
import { providerArgs } from './target.js'

/** One validated analysis request. */
export interface AnalysisRequest {
  kind: JobKind
  target?: string
  selector?: string
  provider?: string
}

const SELECTOR_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  'function',
  'decompile',
  'search',
  'instructions',
])

/** Selector characters REA accepts; a leading dash would be read as a flag. */
const SELECTOR_PATTERN = /^[A-Za-z0-9_.@$:+*?[\]<>~-]{1,200}$/

/**
 * Validate a user-supplied selector (function name, address, or search text).
 *
 * @param selector - candidate selector.
 * @returns true when it is safe to pass as one positional argument.
 */
export function isValidSelector(selector: string): boolean {
  return !selector.startsWith('-') && SELECTOR_PATTERN.test(selector)
}

/**
 * Translate a job request into REA CLI arguments (excluding the Node
 * executable and the REA script itself).
 *
 * @param request - the validated job request.
 * @returns arguments for the REA CLI.
 * @throws ReaError `INVALID_REQUEST` when a required field is missing.
 */
export function buildReaArgs(request: AnalysisRequest): string[] {
  const { kind } = request
  if (kind === 'doctor') return ['doctor', '--json']

  const target = request.target?.trim() ?? ''
  if (target === '') {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, `target is required for ${kind}`)
  }

  const selector = request.selector?.trim()
  if (SELECTOR_KINDS.has(kind) && (selector === undefined || selector === '')) {
    throw new ReaError(ERROR_CODES.INVALID_REQUEST, `selector is required for ${kind}`)
  }
  if (selector !== undefined && !isValidSelector(selector)) {
    throw new ReaError(
      ERROR_CODES.INVALID_REQUEST,
      'selector contains unsupported characters or starts with "-"',
    )
  }

  const provider = providerArgs(request.provider)
  switch (kind) {
    case 'analyze':
      return ['analyze', target, ...provider, '--json']
    case 'function':
      return ['function', target, selector as string, ...provider, '--json']
    case 'decompile':
      return ['decompile', target, selector as string, ...provider, '--json']
    case 'search':
      return ['search', target, selector as string, ...provider, '--json']
    case 'instructions':
      return ['instructions', target, selector as string, ...provider, '--json']
  }
}
