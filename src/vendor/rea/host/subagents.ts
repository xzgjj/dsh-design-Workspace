/**
 * Projection of the Harness subagent service onto the workbench contract.
 *
 * The page never receives Harness Agent or Session objects: this module reads
 * the durable catalog (`listDescendants`), maps it to a small DTO, and forwards
 * one user interrupt. Listing never activates a dormant child.
 */

import { ERROR_CODES, ReaError, SUBAGENT_MAX_DEPTH, SUBAGENT_MAX_PARALLEL } from '../shared/contract.js'
import type { SubagentListView, SubagentView } from '../shared/contract.js'

/** One row of `SubagentRuntime.listDescendants`; structural on purpose. */
export interface SubagentDescendantLike {
  kind: 'child' | 'diagnostic'
  id: string
  name?: string
  description?: string
  path?: string
  depth: number
  activity?: 'running' | 'inactive'
  hasChildren?: boolean
  reason?: string
}

/** The slice of `ctx.subagents` this adapter reads. */
export interface SubagentServiceLike {
  listDescendants(rootSessionId: string, signal?: AbortSignal): Promise<readonly SubagentDescendantLike[]>
  interrupt(targetSessionId: string, authority: { kind: 'user' }): void
}

/** Narrow an untyped service lookup without trusting page input. */
export function asSubagentService(value: unknown): SubagentServiceLike | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const candidate = value as { listDescendants?: unknown; interrupt?: unknown }
  if (typeof candidate.listDescendants !== 'function' || typeof candidate.interrupt !== 'function') {
    return undefined
  }
  return candidate as unknown as SubagentServiceLike
}

/** Diagnostics keep their reason; unknown strings degrade to `unavailable`. */
function diagnosticReason(reason: string | undefined): SubagentView['reason'] {
  return reason === 'corrupt' || reason === 'unsupported' ? reason : 'unavailable'
}

/**
 * Read the active tree below one main-agent Session.
 *
 * @param service - Harness subagent service, or undefined when not mounted.
 * @param conversationId - main agent Session id.
 * @param signal - cancelled when the request is aborted.
 * @returns supported=false when the service is absent; otherwise mapped rows.
 */
export async function listSubagents(
  service: SubagentServiceLike | undefined,
  conversationId: string,
  signal?: AbortSignal,
): Promise<SubagentListView> {
  if (service === undefined) {
    return {
      supported: false,
      subagents: [],
      maxDepth: SUBAGENT_MAX_DEPTH,
      maxParallel: SUBAGENT_MAX_PARALLEL,
      reason: 'Harness subagent service is not mounted',
    }
  }
  if (conversationId.trim() === '') {
    return {
      supported: true,
      subagents: [],
      maxDepth: SUBAGENT_MAX_DEPTH,
      maxParallel: SUBAGENT_MAX_PARALLEL,
      reason: 'no active conversation',
    }
  }
  let rows: readonly SubagentDescendantLike[]
  try {
    rows = await service.listDescendants(conversationId, signal)
  } catch (error) {
    throw new ReaError(ERROR_CODES.PROVIDER_ERROR, `subagent list failed: ${messageOf(error)}`)
  }
  return {
    supported: true,
    subagents: rows.map(row => {
      if (row.kind === 'diagnostic') {
        return {
          id: row.id,
          name: row.path ?? row.name ?? row.id,
          status: 'diagnostic',
          depth: row.depth,
          reason: diagnosticReason(row.reason),
          hasChildren: false,
        }
      }
      return {
        id: row.id,
        name: row.path ?? row.name ?? row.id,
        ...(row.description === undefined ? {} : { description: row.description }),
        status: row.activity === 'running' ? 'running' : 'inactive',
        depth: row.depth,
        hasChildren: row.hasChildren === true,
      }
    }),
    maxDepth: SUBAGENT_MAX_DEPTH,
    maxParallel: SUBAGENT_MAX_PARALLEL,
  }
}

/**
 * Stop one child's current turn. This is not a main-turn cancel: the parent
 * keeps running and the child stays available for later messages.
 *
 * @param service - Harness subagent service.
 * @param sessionId - target child Session id.
 */
export function interruptSubagent(service: SubagentServiceLike | undefined, sessionId: string): void {
  if (service === undefined) {
    throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'Harness subagent service is not mounted')
  }
  const id = sessionId.trim()
  if (id === '') throw new ReaError(ERROR_CODES.INVALID_REQUEST, 'subagent id is required')
  try {
    service.interrupt(id, { kind: 'user' })
  } catch (error) {
    throw new ReaError(ERROR_CODES.PROVIDER_ERROR, `subagent interrupt failed: ${messageOf(error)}`)
  }
}

/** Normalize an unknown thrown value for the unified error exit. */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
