/**
 * 文档数字检查（告警级）：SPEC 里出现的毫秒/秒/MiB 必须能在 NUMBERS.md 找到同值。
 *
 * P0 只告警，不阻断（P5 转阻断）。docs/ 未入库时直接跳过，不制造假红。
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { finish, readText, rel, ROOT } from './lib/common.mjs'

const PATTERN = /(\d+(?:\.\d+)?)\s*(ms|毫秒|秒|MiB|MB)/g

function collectMarkdown(dir, files = []) {
  if (!existsSync(dir)) return files
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectMarkdown(full, files)
    else if (entry.name.endsWith('.md')) files.push(full)
  }
  return files
}

const numbersPath = join(ROOT, 'docs', 'NUMBERS.md')
const numbers = existsSync(numbersPath) ? readText(numbersPath) : ''
if (!numbers) {
  finish('numbers', { ok: true, summary: ['docs/ 未入库，跳过数字检查'], skipped: ['NUMBERS.md 不存在'] })
}

const warnings = []
const files = collectMarkdown(join(ROOT, 'docs'))
for (const file of files) {
  if (file === numbersPath) continue
  for (const match of readText(file).matchAll(PATTERN)) {
    const value = `${match[1]}${match[2]}`
    if (!numbers.includes(value)) warnings.push(`${rel(file)} 出现 ${value}，NUMBERS.md 无同值`)
  }
}

finish('numbers', {
  ok: true,
  summary: [`扫描 ${files.length} 份文档，${warnings.length} 条待补 N 编号`],
  notes: warnings.slice(0, 10),
})

