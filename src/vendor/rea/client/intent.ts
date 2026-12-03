/**
 * Turn a free-form "what do I want to find out" sentence into a first plan
 * draft: the target path and a reasonable operation. This is deliberately
 * local and deterministic — no model call — so the workbench stays usable
 * when the assistant handoff is unavailable.
 */

import type { JobKind } from '../shared/contract.js'

const WINDOWS_PATH = /[A-Za-z]:[\\/][A-Za-z0-9_.\-\\/]+/

const RULES: ReadonlyArray<{ kind: JobKind; pattern: RegExp }> = [
  { kind: 'decompile', pattern: /反编译|伪代码|decompile|pseudo/i },
  { kind: 'function', pattern: /函数|调用|function|call/i },
  { kind: 'search', pattern: /搜索|查找|字符串|search|string/i },
  { kind: 'instructions', pattern: /指令|汇编|instructions|assembly/i },
  { kind: 'analyze', pattern: /分析|概览|analyze|overview/i },
]

/** A plan draft the user can review before running. */
export interface IntentDraft {
  target?: string
  kind?: JobKind
}

/**
 * Extract a Windows path and pick an operation from the sentence.
 *
 * @param text - the user's free-form input.
 * @returns the fields that could be inferred; omitted when not present.
 */
export function parseIntent(text: string): IntentDraft {
  const draft: IntentDraft = {}
  const path = WINDOWS_PATH.exec(text)?.[0]
  if (path !== undefined && path !== '') draft.target = path
  const rule = RULES.find(candidate => candidate.pattern.test(text))
  if (rule !== undefined) draft.kind = rule.kind
  return draft
}
