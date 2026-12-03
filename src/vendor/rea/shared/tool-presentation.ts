/**
 * Human-facing presentation for tool calls and reasoning.
 *
 * The conversation shows a one-line summary per action (like the Harness
 * `ToolRow`), while the trajectory and record views keep the raw payload.
 * These helpers are pure and shared by the Host projection and the page so a
 * stored turn and a live stream never disagree.
 */

/** Characters kept in one tool argument summary. */
export const TOOL_SUMMARY_LIMIT = 120

/** Characters kept in one expanded input/output payload. */
export const TOOL_PAYLOAD_LIMIT = 1200

/** Characters kept in the inline reasoning tail. */
export const THINKING_TAIL_LIMIT = 140

/** Well-known tool names mapped to a short action label. */
const TOOL_LABELS: Readonly<Record<string, string>> = {
  terminal: '运行命令',
  bash: '运行命令',
  shell: '运行命令',
  pwsh: '运行命令',
  cmd: '运行命令',
  read: '读取文件',
  write: '写入文件',
  edit: '修改文件',
  multi_edit: '修改文件',
  apply_patch: '应用补丁',
  glob: '查找文件',
  grep: '搜索代码',
  web_search: '联网搜索',
  rea_web_search: '联网搜索',
  web_fetch: '抓取网页',
  rea_web_fetch: '抓取网页',
  ask_user_question: '向你确认',
  todo_write: '更新计划',
  job: '后台任务',
  subagent: '子代理',
}

/** REA MCP tools mapped to their short action label. */
const REA_LABELS: Readonly<Record<string, string>> = {
  open_binary: '打开目标',
  binary_session: '分析状态',
  close_binary: '关闭目标',
  get_evidence_bundle: '导出证据',
  discover_tools: '发现工具',
  analyze_function: '分析函数',
  decompile_function: '反编译函数',
  decompile: '反编译',
  search_strings: '搜索字符串',
  strings: '提取字符串',
  imports: '导入表',
  exports: '导出表',
  xrefs: '交叉引用',
  sections: '节区',
  functions: '函数列表',
}

/** Arguments preferred as the displayed summary, in priority order. */
const SUMMARY_KEYS: readonly string[] = [
  'description',
  'command',
  'query',
  'question',
  'path',
  'file_path',
  'pattern',
  'url',
  'target',
  'selector',
  'name',
  'prompt',
  'text',
]

/** One tool call's display pieces. */
export interface ToolCallPresentation {
  /** Localized action name, e.g. `运行命令`. */
  label: string
  /** One-line argument summary, e.g. `python -X utf8 -c "…"`. */
  summary: string
}

/**
 * Short action label for one wire tool name.
 *
 * @param name - tool name as the model sees it.
 * @returns a localized label, or the wire name when unknown.
 */
export function toolLabel(name: string): string {
  const known = TOOL_LABELS[name]
  if (known !== undefined) return known
  if (name.startsWith('mcp__rea__')) {
    const short = name.slice('mcp__rea__'.length)
    return REA_LABELS[short] ?? `REA ${short}`
  }
  return name
}

/**
 * One-line summary of the tool arguments.
 *
 * @param name - wire tool name.
 * @param raw - raw JSON arguments as the model produced them.
 * @returns a flattened summary, never empty when raw is non-empty.
 */
export function toolArgumentSummary(_name: string, raw: string): string {
  const args = parseArguments(raw)
  if (args === null) return oneLine(raw, TOOL_SUMMARY_LIMIT)
  for (const key of SUMMARY_KEYS) {
    const value = args[key]
    if (value === undefined || value === null) continue
    const text = valueText(value)
    if (text !== '') return firstLine(text, TOOL_SUMMARY_LIMIT)
  }
  const keys = Object.keys(args)
  if (keys.length === 0) return ''
  const compact = keys.map(key => `${key}=${valueText(args[key])}`).join(' ')
  return oneLine(compact, TOOL_SUMMARY_LIMIT)
}

/**
 * Fold a tool call into its display pieces.
 *
 * @param name - wire tool name.
 * @param raw - raw JSON arguments.
 * @returns label plus summary.
 */
export function presentToolCall(name: string, raw: string): ToolCallPresentation {
  return { label: toolLabel(name), summary: toolArgumentSummary(name, raw) }
}

/**
 * Text shown in the collapsed tool row.
 *
 * A failed call shows its first error line, like the Harness error row; a
 * successful call keeps the command/query summary (never the raw output).
 *
 * @param summary - argument summary from {@link presentToolCall}.
 * @param result - raw result text.
 * @param ok - whether the call succeeded; undefined while running.
 * @returns the collapsed row text.
 */
export function toolRowText(summary: string, result: string, ok: boolean | undefined): string {
  if (ok !== false) return summary
  const failure = firstLine(cleanTerminal(result), TOOL_SUMMARY_LIMIT)
  return failure === '' ? `${summary === '' ? '调用失败' : summary} · 失败` : failure
}

/**
 * Bounded input payload for the expanded IN section.
 *
 * JSON arguments are pretty-printed like the Harness tool body, so a long
 * command or nested object stays readable once expanded.
 *
 * @param raw - original arguments text.
 * @param limit - characters kept before an ellipsis.
 * @returns cleaned text, at most `limit` characters plus the marker.
 */
export function toolInputPayload(raw: string, limit = TOOL_PAYLOAD_LIMIT): string {
  const args = parseArguments(raw)
  if (args === null) return toolPayload(raw, limit)
  try {
    return toolPayload(JSON.stringify(args, null, 2), limit)
  } catch {
    return toolPayload(raw, limit)
  }
}

/**
 * Bounded raw payload for an expanded IN/OUT section.
 *
 * @param raw - original arguments or result text.
 * @param limit - characters kept before an ellipsis.
 * @returns cleaned text, at most `limit` characters plus the marker.
 */
export function toolPayload(raw: string, limit = TOOL_PAYLOAD_LIMIT): string {
  const text = cleanTerminal(raw).trim()
  return text.length <= limit ? text : `${text.slice(0, limit)}…`
}

/**
 * Latest non-empty line of reasoning, for the collapsed Think row.
 *
 * @param text - accumulated reasoning text.
 * @param limit - characters kept before an ellipsis.
 * @returns one line, possibly empty.
 */
export function thinkingTail(text: string, limit = THINKING_TAIL_LIMIT): string {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
  const last = lines.at(-1) ?? ''
  return last.length <= limit ? last : `${last.slice(0, limit)}…`
}

/**
 * First non-empty line of reasoning, for a settled Think row.
 *
 * The Harness switches a Think row from the live tail to its first line once
 * the block stops streaming; a settled row must not keep scrolling.
 *
 * @param text - complete reasoning text.
 * @param limit - characters kept before an ellipsis.
 * @returns one line, possibly empty.
 */
export function thinkingHead(text: string, limit = THINKING_TAIL_LIMIT): string {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(line => line !== '')
  const first = lines[0] ?? ''
  return first.length <= limit ? first : `${first.slice(0, limit)}…`
}

/**
 * Collapsed summary for a persisted row written before the summary split.
 *
 * Legacy rows stored raw arguments or raw results as `text`; a reopened turn
 * must never paint that JSON as a conversation summary. Result payloads
 * collapse to a count, terminal banners to a state line, and anything else to
 * its first line.
 *
 * @param raw - legacy row text.
 * @returns a one-line summary, never raw JSON.
 */
export function legacyTextSummary(raw: string): string {
  const text = raw.trim()
  if (text === '') return ''
  if (text.startsWith('started terminal session')) return '终端会话已启动'
  const args = parseArguments(text)
  if (args !== null) {
    const results = args.results
    if (Array.isArray(results)) return `已返回 ${String(results.length)} 条结果`
    const error = args.error
    if (typeof error === 'string' && error !== '') return firstLine(error, TOOL_SUMMARY_LIMIT)
    return toolArgumentSummary('tool', text)
  }
  return firstLine(text, TOOL_SUMMARY_LIMIT)
}

/** Parse JSON object arguments; null when the model sent plain text. */
function parseArguments(raw: string): Record<string, unknown> | null {
  const text = raw.trim()
  if (text === '' || text.startsWith('{') === false) return null
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Render one argument value as flat text. */
function valueText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(item => valueText(item)).filter(item => item !== '').join(' ')
  if (typeof value === 'object' && value !== null) {
    try {
      return JSON.stringify(value)
    } catch {
      return '[object]'
    }
  }
  return ''
}

/** Keep the first meaningful line of a multi-line value. */
function firstLine(text: string, limit: number): string {
  const flat = text.replace(/\r/g, '').split('\n').find(line => line.trim() !== '') ?? ''
  return oneLine(flat, limit)
}

/** Strip ANSI escapes and collapse whitespace, then truncate. */
export function oneLine(text: string, limit: number): string {
  const flat = cleanTerminal(text).replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit)}…`
}

/** Remove ANSI colour codes and carriage-return progress noise. */
function cleanTerminal(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escapes are exactly what this cleanup targets.
  return text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '\n')
}
