/**
 * 文字工位的段落级 diff 与逐段取舍。
 *
 * 纯函数、无 DOM 依赖，供客户端面板与单测共用；段落以空行或换行分隔。
 */

import type { TextDoc } from './contract.js'

function paragraphs(value: string): string[] {
 return value.split(/\n+/).map(line => line.trim()).filter(Boolean)
}

/** 生成段落 diff：相同 keep、改写 replace、仅原文 delete、仅新文 add。 */
export function diffParagraphs(source: string, rewritten: string): TextDoc['segments'] {
 const left = paragraphs(source)
 const right = paragraphs(rewritten)
 const segments: TextDoc['segments'] = []
 for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
  const before = left[index] ?? ''
  const after = right[index] ?? ''
  const kind = before === after ? 'keep' : before === '' ? 'add' : after === '' ? 'delete' : 'replace'
  segments.push({ id: `seg-${index + 1}`, kind, before, after })
 }
 return segments
}

/** 按段采用改写或还原原文，并把选择写回两侧正文。 */
export function chooseSegment(text: TextDoc, segment: TextDoc['segments'][number], side: 'before' | 'after'): TextDoc {
 const index = text.segments.findIndex(item => item.id === segment.id)
 const chosen = side === 'before' ? segment.before : segment.after
 const sourceLines = paragraphs(text.source)
 const rewrittenLines = paragraphs(text.rewritten)
 const apply = (lines: string[]): void => {
  if (index >= 0 && index < lines.length) {
   if (chosen === '') lines.splice(index, 1)
   else lines[index] = chosen
  } else if (chosen !== '') {
   lines.push(chosen)
  }
 }
 apply(sourceLines)
 apply(rewrittenLines)
 const source = sourceLines.join('\n\n')
 const rewritten = rewrittenLines.join('\n\n')
 return { ...text, source, rewritten, segments: diffParagraphs(source, rewritten) }
}
