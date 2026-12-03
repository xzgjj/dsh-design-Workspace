/**
 * Capability profiles: the code-level tool surface for one agent turn.
 *
 * A profile is not prompt text. It registers a monotonic `tools.guard()` on the
 * agent scope, so a denied tool is refused before its body runs and the model
 * receives a structured error instead of a silent no-op.
 *
 * Profiles:
 * - `full` — the workbench default; every tool the Host mounted stays available.
 * - `safe-chat` — conversation only: `ask_user_question` plus the read-only web
 *   adapters. No shell, no filesystem, no MCP project tool.
 * - `rea-readonly` — `safe-chat` plus the REA MCP analysis tools (read-only).
 */

import type { CapabilityProfile } from '../shared/contract.js'
import { CAPABILITY_PROFILES } from '../shared/contract.js'

/** Tools a conversation-only turn may call. */
const SAFE_CHAT_TOOLS: ReadonlySet<string> = new Set([
  'ask_user_question',
  'rea_web_search',
  'rea_web_fetch',
])

/** Prefix of the REA MCP server's read-only analysis tools. */
const REA_TOOL_PREFIX = 'mcp__rea__'

/** Structural view of the execution a guard receives. */
export interface GuardedExecution {
  readonly name: string
}

/** Structural view of the scoped tool registry exposed during agent setup. */
export interface CapabilityContext {
  tools?: {
    register?(definition: unknown): (() => void) | void
    guard?(guard: (execution: GuardedExecution) => string | undefined): () => void
  }
}

/** Whether a value is one of the supported profile names. */
export function isCapabilityProfile(value: unknown): value is CapabilityProfile {
  return typeof value === 'string' && (CAPABILITY_PROFILES as readonly string[]).includes(value)
}

/**
 * Whether one tool name belongs to the profile.
 *
 * @param profile - requested surface.
 * @param name - tool name as the model sees it.
 * @returns true when the call may proceed.
 */
export function allowsTool(profile: CapabilityProfile, name: string): boolean {
  if (profile === 'full') return true
  if (SAFE_CHAT_TOOLS.has(name)) return true
  if (profile === 'rea-readonly' && name.startsWith(REA_TOOL_PREFIX)) return true
  return false
}

/**
 * Build the guard for one profile.
 *
 * @param profile - requested surface.
 * @returns a guard, or undefined for `full` (nothing to deny).
 */
export function toolGuard(profile: CapabilityProfile): ((execution: GuardedExecution) => string | undefined) | undefined {
  if (profile === 'full') return undefined
  return execution => (allowsTool(profile, execution.name)
    ? undefined
    : `TOOL_DENIED: ${execution.name} is outside the ${profile} profile`)
}

/**
 * Register the profile guard on an agent scope.
 *
 * Registration is optional: a Host that does not expose `tools.guard()` still
 * runs, exactly like the optional web tools. MCP tools are mounted elsewhere and
 * are matched by name, so this guard also covers tools this plugin never declared.
 *
 * @param ctx - scoped setup context.
 * @param profile - surface for this agent.
 */
export function registerCapabilityGuard(ctx: CapabilityContext | undefined, profile: CapabilityProfile): void {
  if (ctx?.tools === undefined || typeof ctx.tools.guard !== 'function') return
  const guard = toolGuard(profile)
  if (guard === undefined) return
  try {
    ctx.tools.guard(guard)
  } catch {
    // Optional capability: never fail agent creation because a guard cannot mount.
  }
}
