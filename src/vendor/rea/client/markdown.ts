/**
 * Small Markdown reader for assistant answers.
 *
 * The Harness renders assistant text through its `MarkdownText` primitive; the
 * workbench transcript used to flatten emphasis and headings, which turned long
 * answers into an unformatted wall. This parser keeps the same useful subset —
 * paragraphs, headings, lists, quotes, fenced code, bold, inline code, links —
 * and returns plain data so the React layer can render it without
 * `dangerouslySetInnerHTML`.
 */

/** One inline span. */
export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'em'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string }

/** One block-level element. */
export type MarkdownBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'rule' }

const BLOCK_START = /^(?:\s*```|\s*#{1,6}\s|\s*[-*+]\s|\s*\d+\.\s|\s*>\s|\s*(?:---|\*\*\*)\s*$)/

/** Parse a Markdown document into renderable blocks. */
export function parseMarkdown(source: string): MarkdownBlock[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let index = 0
  while (index < lines.length) {
    const line = lines[index] ?? ''
    if (line.trim() === '') {
      index += 1
      continue
    }
    const fence = /^\s*```([A-Za-z0-9_+-]*)\s*$/.exec(line)
    if (fence !== null) {
      const language = fence[1] ?? ''
      const body: string[] = []
      index += 1
      while (index < lines.length && !/^\s*```\s*$/.test(lines[index] ?? '')) {
        body.push(lines[index] ?? '')
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ kind: 'code', language, text: body.join('\n') })
      continue
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading !== null) {
      blocks.push({ kind: 'heading', level: (heading[1] ?? '#').length, text: heading[2] ?? '' })
      index += 1
      continue
    }
    if (/^\s*(?:---|\*\*\*)\s*$/.test(line)) {
      blocks.push({ kind: 'rule' })
      index += 1
      continue
    }
    const bullet = /^\s*[-*+]\s+(.+)$/.exec(line)
    const numbered = /^\s*\d+\.\s+(.+)$/.exec(line)
    if (bullet !== null || numbered !== null) {
      const ordered = numbered !== null
      const items: string[] = []
      while (index < lines.length) {
        const next = lines[index] ?? ''
        const item = ordered ? /^\s*\d+\.\s+(.+)$/.exec(next) : /^\s*[-*+]\s+(.+)$/.exec(next)
        if (item === null) break
        items.push(item[1] ?? '')
        index += 1
      }
      blocks.push({ kind: 'list', ordered, items })
      continue
    }
    if (/^\s*>\s?/.test(line)) {
      const body: string[] = []
      while (index < lines.length && /^\s*>\s?/.test(lines[index] ?? '')) {
        body.push((lines[index] ?? '').replace(/^\s*>\s?/, ''))
        index += 1
      }
      blocks.push({ kind: 'quote', text: body.join('\n') })
      continue
    }
    const paragraph: string[] = [line]
    index += 1
    while (index < lines.length) {
      const next = lines[index] ?? ''
      if (next.trim() === '' || BLOCK_START.test(next)) break
      paragraph.push(next)
      index += 1
    }
    blocks.push({ kind: 'paragraph', text: paragraph.join('\n') })
  }
  return blocks
}

/** Split one line into text, emphasis, code, and link spans. */
export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = []
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)|\*[^*\n]+\*)/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const raw = match[0]
    const at = match.index ?? 0
    if (at > cursor) tokens.push({ type: 'text', text: text.slice(cursor, at) })
    tokens.push(inlineToken(raw))
    cursor = at + raw.length
  }
  if (cursor < text.length) tokens.push({ type: 'text', text: text.slice(cursor) })
  return tokens.length === 0 ? [{ type: 'text', text }] : tokens
}

function inlineToken(raw: string): InlineToken {
  if (raw.startsWith('**') && raw.endsWith('**')) return { type: 'strong', text: raw.slice(2, -2) }
  if (raw.startsWith('`') && raw.endsWith('`')) return { type: 'code', text: raw.slice(1, -1) }
  if (raw.startsWith('*') && raw.endsWith('*')) return { type: 'em', text: raw.slice(1, -1) }
  const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(raw)
  if (link !== null) return { type: 'link', text: link[1] ?? '', href: link[2] ?? '' }
  return { type: 'text', text: raw }
}
