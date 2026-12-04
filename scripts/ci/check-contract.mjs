#!/usr/bin/env node
/**
 * 契约门禁：真实注册的路由必须与 `scripts/ci/contract-baseline.json` 一致。
 *
 * 设计文档不入库（`docs/` 在 .gitignore 里），所以这里不做文档比对——快照是唯一契约源，
 * 改路由不更新快照即红。
 *
 * 用法：
 *   node scripts/ci/check-contract.mjs            # 校验
 *   node scripts/ci/check-contract.mjs --write    # 用当前代码重写快照（需人工确认 diff）
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finish, ROOT } from './lib/common.mjs'

const NAME = 'contract'
const BASELINE = join(ROOT, 'scripts', 'ci', 'contract-baseline.json')
const PREFIX = '/des-design/api'

/** rea 的端点在 vendor 里按字符串分发，不在 Hono 路由表里；单独从源码读。 */
const REA_ROUTES_SRC = join(ROOT, 'src', 'vendor', 'rea', 'host', 'routes.ts')

/** 只走 405 兜底、不构成对外契约的路径。 */
const IGNORED_PATHS = new Set([`${PREFIX}/status`])

/** 参数占位归一：`:id` / `:file` 一律视为同一段，避免写法差异造成假红。 */
function normalize(line) {
  return line.replace(/:\w+(?=\/|$)/g, ':param')
}

/**
 * 真实 app 的路由表。
 *
 * `app.all` 会为每个路径生成一条 `ALL` 记录，那是方法兜底而非契约本身，
 * 这里只保留具体方法。临时数据目录用完即删，不碰用户数据。
 */
async function readActualRoutes() {
  const dir = await mkdtemp(join(tmpdir(), 'des-contract-'))
  try {
    const mod = await import('../../lib/host/index.js')
    const status = async () => ({ ok: true, engine: { ok: false }, runtime: {} })
    const app = mod.createDataApp(dir, status, { get: () => undefined })
    const routes = (app.routes ?? [])
      .map(route => ({ method: String(route.method).toUpperCase(), path: String(route.path) }))
      .filter(route => route.method !== 'ALL' && !IGNORED_PATHS.has(route.path))
      .map(route => normalize(`${route.method} ${route.path}`))
    return [...new Set(routes)].sort()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** vendor 源码里 `/rea/api/<suffix>` 的全部端点；对外路径多一层 `/rea` 前缀。 */
async function readReaRoutes() {
  const text = await readFile(REA_ROUTES_SRC, 'utf8')
  const found = new Set()
  const re = /if \(path === '\/rea\/api\/([^']+)'\) \{/g
  let match
  while ((match = re.exec(text)) !== null) found.add(normalize(`${PREFIX}/rea/api/${match[1]}`))
  return [...found].sort()
}

async function main() {
  const write = process.argv.includes('--write')
  const actual = await readActualRoutes()
  const rea = await readReaRoutes()

  if (write) {
    const payload = { generatedAt: new Date().toISOString(), routes: actual, reaRoutes: rea }
    await writeFile(BASELINE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    console.log(`已写入 ${BASELINE}：${actual.length} 条路由 + ${rea.length} 条 rea 端点`)
    finish(NAME, { ok: true, summary: [`写入快照 ${actual.length + rea.length} 条`] })
    return
  }

  const baseline = JSON.parse(await readFile(BASELINE, 'utf8'))
  const expected = (baseline.routes ?? []).map(normalize)
  const expectedRea = (baseline.reaRoutes ?? []).map(normalize)
  const issues = []

  for (const line of actual) if (!expected.includes(line)) issues.push(`代码有、快照没有：${line}`)
  for (const line of expected) if (!actual.includes(line)) issues.push(`快照有、代码没有：${line}`)
  for (const line of rea) if (!expectedRea.includes(line)) issues.push(`rea 有、快照没有：${line}`)
  for (const line of expectedRea) if (!rea.includes(line)) issues.push(`快照有、rea 没有：${line}`)

  // 设计文档不入库（见 .gitignore）：契约只以快照为准，这里不再做"有 docs 才对齐"的
  // 分支——那个分支在 CI 与本地都不成立，只会打印一句"跳过"，等于假绿。
  if (issues.length) {
    console.error('✗ 契约不一致：')
    for (const item of issues) console.error(`  - ${item}`)
    console.error('  有意的变更请跑 `node scripts/ci/check-contract.mjs --write` 并同步 docs/CONTRACT.md')
    finish(NAME, { ok: false, issues })
    return
  }
  console.log(`✓ 契约一致：${expected.length} 条路由、${rea.length} 条 rea 端点`)
  finish(NAME, { ok: true, summary: [`${expected.length} 条路由`], notes: ['docs 不入库，契约只以快照为准'] })
}

main().catch(error => {
  console.error(error)
  finish(NAME, { ok: false, issues: [String(error?.message ?? error)] })
})
