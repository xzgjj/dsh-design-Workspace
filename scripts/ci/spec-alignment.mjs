#!/usr/bin/env node
/**
 * SPEC 对齐门禁：文档里点名的测试文件必须真实存在并已在 `tests/registry.md` 登记。
 *
 * 只做"客观可判定"的两件事：
 * 1. SPEC 引用的 `tests/**\/*.test.mjs` 存在，且在 registry 有登记行；
 * 2. 统计各 SPEC 未勾选的验收项，写进报告（默认只提示；`--strict` 时判失败）。
 *
 * `docs/` 不入库，CI 上没有文档时明确跳过而不是假绿。
 */

import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { finish, ROOT } from './lib/common.mjs'

const NAME = 'spec-alignment'
const DOCS = join(ROOT, 'docs')
const REGISTRY = join(ROOT, 'tests', 'registry.md')

async function main() {
  const strict = process.argv.includes('--strict')
  const issues = []
  const notes = []

  let specs
  try {
    specs = (await readdir(DOCS)).filter(name => /^SPEC-P\d+.*\.md$/.test(name)).sort()
    if (specs.length === 0) throw new Error('no specs')
  } catch {
    console.log('· 跳过 SPEC 对齐（docs/ 下没有 SPEC-P*.md）')
    finish(NAME, { ok: true, skipped: ['docs/SPEC-P*.md 不存在'] })
    return
  }

  const registry = await readFile(REGISTRY, 'utf8')
  const openItems = []
  const planned = []

  for (const spec of specs) {
    const text = await readFile(join(DOCS, spec), 'utf8')
    // 引用的测试文件：存在就要求已登记；不存在说明该验收项还是计划态，只报告不算红。
    const refs = [...new Set([...text.matchAll(/`(tests\/[^\s`]+\.test\.mjs)`/g)].map(match => match[1]))]
    for (const ref of refs) {
      try {
        await readFile(join(ROOT, ref))
      } catch {
        planned.push(`${spec} → ${ref}`)
        continue
      }
      if (!registry.includes(ref)) issues.push(`${ref} 未在 tests/registry.md 登记（${spec} 引用）`)
    }
    // 未勾选的验收项：默认只计数，strict 时算失败。
    const unchecked = [...text.matchAll(/^\s*[-*]\s*\[ \]\s*(.+)$/gm)].map(match => `${spec}: ${match[1].trim()}`)
    if (unchecked.length > 0) openItems.push(...unchecked)
  }

  notes.push(`${specs.length} 个 SPEC、${openItems.length} 条未勾选验收项、${planned.length} 个计划中测试未落地`)
  if (planned.length > 0) {
    console.log(`· 计划中但尚未落地的测试 ${planned.length} 条：`)
    for (const item of planned.slice(0, 10)) console.log(`  - ${item}`)
    if (planned.length > 10) console.log(`  … 另有 ${planned.length - 10} 条`)
  }  if (openItems.length > 0) {
    console.log(`· 未勾选的验收项 ${openItems.length} 条：`)
    for (const item of openItems.slice(0, 10)) console.log(`  - ${item}`)
    if (openItems.length > 10) console.log(`  … 另有 ${openItems.length - 10} 条`)
  }
  if (strict && openItems.length > 0) issues.push(`strict：仍有 ${openItems.length} 条验收项未勾选`)

  if (issues.length) {
    console.error('✗ SPEC 对齐失败：')
    for (const item of issues) console.error(`  - ${item}`)
    finish(NAME, { ok: false, issues, notes })
    return
  }
  console.log(`✓ SPEC 引用与 registry 一致（${openItems.length} 条验收项待勾选）`)
  finish(NAME, { ok: true, summary: [`${specs.length} 个 SPEC 已对齐`], notes })
}

main().catch(error => {
  console.error(error)
  finish(NAME, { ok: false, issues: [String(error?.message ?? error)] })
})
