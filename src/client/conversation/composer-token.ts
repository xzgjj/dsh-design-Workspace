/**
 * 输入器 token 解析（纯函数，无 React、无 DOM）。
 *
 * 只回答三件事：光标前是否有一个可展开的 `@` / `/` token、选择候选后怎么替换、
 * 候选怎么过滤。首页与工位共用同一份规则，避免两处对"邮箱里的 @ 算不算引用"
 * 给出不同答案。
 *
 * 规则（与 DeepSeek Harness 的输入器一致）：
 * - `@` 必须位于行首、空白或非 ASCII 词字符之后，且 `@` 与光标之间没有空白；
 *   邮箱/账号片段（前一个是 ASCII 字母数字）不触发。
 * - `/` 只认整段输入（允许前置空格）的第一个 token，查询串不含空白；
 * - 两者都只在光标之前判断，不会"看未来"。
 */

/** 候选类型：文件引用 / 斜杠命令。 */
export type TokenKind = 'mention' | 'slash'

/** 光标前命中的 token；`end` 是命中时的光标位置。 */
export interface TokenHit {
  kind: TokenKind
  /** token 起始下标（`@` 或 `/` 的位置）。 */
  start: number
  /** token 结束下标（等于调用时的光标）。 */
  end: number
  /** token 之后到光标的查询串，可能为空。 */
  query: string
}

/** 候选条目：目录与文件都算，`isDirectory` 决定点击行为。 */
export interface TokenEntry {
  name: string
  path: string
  isDirectory: boolean
}

/** 把光标夹到 `[0, text.length]`，负值与非整数按 0 处理。 */
function clampCaret(text: string, caret: number): number {
  if (!Number.isInteger(caret) || caret < 0) return 0
  return Math.min(caret, text.length)
}

/** 斜杠命令：整段输入只允许空白 + `/` + 无空白查询串。 */
function slashHit(head: string): TokenHit | null {
  const match = /^([ \t]*)\/([^\s/]*)$/u.exec(head)
  if (match === null) return null
  const lead = match[1] ?? ''
  return { kind: 'slash', start: lead.length, end: head.length, query: match[2] ?? '' }
}

/** 引用：从光标往回找最近一个"词边界上的 @"，且后面没有空白。 */
function mentionHit(head: string): TokenHit | null {
  const at = head.lastIndexOf('@')
  if (at === -1) return null
  const before = head[at - 1]
  // 邮箱/账号里的 @ 不触发；中文紧贴 `参考@文件` 仍算引用。
  if (before !== undefined && !/\s/u.test(before) && /[A-Za-z0-9._%+-]/u.test(before)) return null
  const query = head.slice(at + 1)
  if (/\s/u.test(query)) return null
  return { kind: 'mention', start: at, end: head.length, query }
}

/**
 * 找光标前可展开的 token。
 *
 * @param text - 输入框全文。
 * @param caret - 光标位置（`selectionStart`）。
 * @returns 命中时返回 token，否则 null。
 */
export function findToken(text: string, caret: number): TokenHit | null {
  const head = text.slice(0, clampCaret(text, caret))
  return slashHit(head) ?? mentionHit(head)
}

/**
 * 用选中项替换 token，并给出替换后的光标位置。
 *
 * @param text - 原输入框全文。
 * @param hit - `findToken` 的结果（`end` 必须对应替换时的文本位置）。
 * @param insert - 要插入的文本（命令名或 `@path`）。
 */
export function replaceToken(text: string, hit: TokenHit, insert: string): { text: string; caret: number } {
  const before = text.slice(0, hit.start)
  const after = text.slice(hit.end)
  return { text: `${before}${insert}${after}`, caret: before.length + insert.length }
}

/**
 * 把绝对路径写成引用 token：含空白或引号时加引号并转义。
 *
 * @param path - 宿主给出的绝对路径。
 */
export function quoteMention(path: string): string {
  if (!/[\s"]/u.test(path)) return `@${path}`
  return `@"${path.replaceAll('"', '\\"')}"`
}

/**
 * 过滤候选：目录在前、文件在后，名称包含查询串（不区分大小写）。
 *
 * 不过滤路径，避免用户用一段路径猜目录；目录导航交给列表本身。
 *
 * @param entries - 当前目录的全部条目。
 * @param query - `@` 或 `/` 之后的查询串。
 * @param limit - 最多返回条数。
 */
export function filterEntries(entries: TokenEntry[], query: string, limit = 12): TokenEntry[] {
  const needle = query.trim().toLowerCase()
  const matched = entries.filter(entry => needle === '' || entry.name.toLowerCase().includes(needle))
  const directories = matched.filter(entry => entry.isDirectory)
  const files = matched.filter(entry => !entry.isDirectory)
  return [...directories, ...files].slice(0, limit)
}
