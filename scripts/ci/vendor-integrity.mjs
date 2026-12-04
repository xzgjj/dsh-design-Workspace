#!/usr/bin/env node
/**
 * vendor 完整性门禁：`src/vendor/rea/` 是复用来的第三方源码，只允许"原样搬运 + 白名单裁剪"。
 *
 * 校验三件事（硬失败）：
 * 1. 每个文件的 sha256 与 `MANIFEST.json` 一致（防止被悄悄改写）；
 * 2. 白名单删除的文件确实不存在（`client/entry.ts`、`host/index.ts`）；
 * 3. 每个声明过的本地补丁（`patches`）都有 `ref` 与 `reason`，且文件仍在 vendor 里。
 *
 * 另有一件事只报告不失败（漂移）：
 * 3. 上游 `D:\dsh\plugins\dsh-rea\src` 正在持续开发，工作区内容随时会超过我们的基线。
 *    因此与上游的差异按"漂移"输出 —— 列出文件与上游 commit，由同步阶段（P13）处理；
 *    只有当 MANIFEST 记录的 commit 与上游 HEAD 相同、且上游工作区干净时，
 *    差异才算"记录失真"，直接失败。
 * 4. 登记在 `patches` 里的文件是**有意偏离上游**的修复（例如 P34 对话机制），
 *    不再算漂移；但补丁必须写明 ref 与 reason，且上游基线变化时要提示复核。
 *
 * 用法：
 *   node scripts/ci/vendor-integrity.mjs            # 校验
 *   node scripts/ci/vendor-integrity.mjs --write    # 重新生成 MANIFEST（需人工确认 diff）
 */

import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'
import { finish, ROOT } from './lib/common.mjs'

const NAME = 'vendor-integrity'
const VENDOR = join(ROOT, 'src', 'vendor', 'rea')
const MANIFEST = join(VENDOR, 'MANIFEST.json')
const UPSTREAM = join(ROOT, '..', 'dsh-rea', 'src')
const UPSTREAM_REPO = join(ROOT, '..', 'dsh-rea')

/** 复用白名单：这两个文件由本插件自己实现，不搬运。 */
const EXCLUDED = new Set(['client/entry.ts', 'host/index.ts'])

const run = promisify(execFile)

/** 递归列出目录下所有文件（相对路径用 `/` 分隔，保证跨平台一致）。 */
async function listFiles(root) {
  const entries = await readdir(root, { recursive: true, withFileTypes: true })
  return entries
    .filter(entry => entry.isFile())
    .map(entry => relative(root, join(entry.parentPath ?? entry.path, entry.name)).split('\\').join('/'))
    .filter(path => !path.endsWith('MANIFEST.json'))
    .sort()
}

/** 文件 sha256。 */
async function hashOf(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

/** 生成 `{ path: sha256 }`。 */
async function hashTree(root) {
  const files = await listFiles(root)
  const map = {}
  for (const file of files) map[file] = await hashOf(join(root, file))
  return map
}

/** 上游当前提交与工作区是否干净；拿不到就当"上游不可用"。 */
async function upstreamState() {
  try {
    const { stdout: head } = await run('git', ['-C', UPSTREAM_REPO, 'rev-parse', 'HEAD'])
    const { stdout: status } = await run('git', ['-C', UPSTREAM_REPO, 'status', '--porcelain'])
    return { head: head.trim(), dirty: status.trim() !== '' }
  } catch {
    return null
  }
}

async function main() {
  const write = process.argv.includes('--write')
  const actual = await hashTree(VENDOR)
  const upstream = await upstreamState()

  if (write) {
    const existing = await readManifest()
    const payload = {
      generatedAt: new Date().toISOString(),
      upstream: '../dsh-rea/src',
      upstreamCommit: upstream?.head ?? null,
      upstreamDirty: upstream?.dirty ?? null,
      files: actual,
      // 补丁台账是人工声明，重算哈希时必须保留，不能被 --write 抹掉。
      ...(existing?.patches === undefined ? {} : { patches: existing.patches }),
    }
    await writeFile(MANIFEST, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    console.log(`已写入 ${MANIFEST}：${Object.keys(actual).length} 个文件，基线 ${upstream?.head ?? 'unknown'}`)
    finish(NAME, { ok: true, summary: [`写入 ${Object.keys(actual).length} 个文件的哈希`] })
    return
  }

  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'))
  const expected = manifest.files ?? {}
  const patches = typeof manifest.patches === 'object' && manifest.patches !== null ? manifest.patches : {}
  const issues = []

  for (const [file, hash] of Object.entries(actual)) {
    if (EXCLUDED.has(file)) issues.push(`白名单文件不应存在：${file}`)
    if (expected[file] === undefined) issues.push(`清单缺文件：${file}`)
    else if (expected[file] !== hash) issues.push(`内容被改动：${file}`)
  }
  for (const file of Object.keys(expected)) {
    if (actual[file] === undefined) issues.push(`清单有、目录没有：${file}`)
  }
  for (const [file, patch] of Object.entries(patches)) {
    if (actual[file] === undefined) issues.push(`补丁文件不在 vendor：${file}`)
    if (typeof patch?.ref !== 'string' || patch.ref.trim() === '') issues.push(`补丁缺 ref：${file}`)
    if (typeof patch?.reason !== 'string' || patch.reason.trim() === '') issues.push(`补丁缺 reason：${file}`)
  }

  // 上游存在时才比对；CI 上没有上游是正常情况。
  const notes = []
  const drift = []
  if (upstream !== null) {
    const head = upstream.head
    let upstreamTree = null
    try {
      upstreamTree = await hashTree(UPSTREAM)
      for (const [file, hash] of Object.entries(actual)) {
        if (EXCLUDED.has(file)) continue
        // 登记过的本地补丁本来就和上游不同，不算漂移。
        if (patches[file] !== undefined) continue
        const source = upstreamTree[file]
        if (source === undefined) drift.push(`上游没有对应文件：${file}`)
        else if (source !== hash) drift.push(`上游已改：${file}`)
      }
      for (const [file, patch] of Object.entries(patches)) {
        const source = upstreamTree[file]
        if (source !== undefined && patch?.upstreamSha !== source) {
          notes.push(`补丁上游基线已变：${file}`)
        }
      }
    } catch {
      notes.push('上游目录存在但读取失败，跳过内容比对')
    }
    const baseline = manifest.upstreamCommit ?? null
    const sameCommit = baseline === head
    notes.push(`上游 HEAD ${head.slice(0, 7)}${upstream.dirty ? '（工作区有未提交改动）' : ''}；基线 ${baseline === null ? '未记录' : baseline.slice(0, 7)}`)
    // 只有当基线就是 HEAD、且上游干净时，差异才说明"记录与实际不符"，属硬错误。
    if (sameCommit && !upstream.dirty) {
      for (const item of drift) issues.push(`记录失真（基线=HEAD 但内容不同）：${item}`)
      drift.length = 0
    }
  } else {
    notes.push('未找到本地上游 dsh-rea，跳过上游比对')
  }

  if (drift.length > 0) {
    console.warn('⚠ 上游漂移（不阻断，待 P13 同步）：')
    for (const item of drift) console.warn(`  - ${item}`)
    notes.push(`上游漂移 ${drift.length} 个文件`)
  }

  if (issues.length) {
    console.error('✗ vendor 完整性失败：')
    for (const item of issues) console.error(`  - ${item}`)
    finish(NAME, { ok: false, issues })
    return
  }
  console.log(`✓ vendor 自洽：${Object.keys(actual).length} 个文件；补丁 ${Object.keys(patches).length} 个；漂移 ${drift.length} 个`)
  finish(NAME, {
    ok: true,
    summary: [`${Object.keys(actual).length} 个文件与清单一致；${Object.keys(patches).length} 个登记补丁`],
    notes,
  })
}

/** 读取现有 MANIFEST；首次生成或文件损坏时返回 null。 */
async function readManifest() {
  try {
    return JSON.parse(await readFile(MANIFEST, 'utf8'))
  } catch {
    // 首次生成没有清单；这里只影响 --write，不影响校验。
    return null
  }
}

main().catch(error => {
  console.error(error)
  finish(NAME, { ok: false, issues: [String(error?.message ?? error)] })
})
