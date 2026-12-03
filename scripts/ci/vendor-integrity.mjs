#!/usr/bin/env node
/**
 * vendor 完整性门禁：`src/vendor/rea/` 是复用来的第三方源码，只允许"原样搬运 + 白名单裁剪"。
 *
 * 校验三件事：
 * 1. 每个文件的 sha256 与 `MANIFEST.json` 一致（防止被悄悄改写）；
 * 2. 白名单删除的文件确实不存在（`client/entry.ts`、`host/index.ts`）；
 * 3. 本机存在上游 `D:\dsh\plugins\dsh-rea\src` 时，文件清单与哈希与上游一致（防宿主漂移）。
 *
 * 用法：
 *   node scripts/ci/vendor-integrity.mjs            # 校验
 *   node scripts/ci/vendor-integrity.mjs --write    # 重新生成 MANIFEST（需人工确认 diff）
 */

import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { finish, ROOT } from './lib/common.mjs'

const NAME = 'vendor-integrity'
const VENDOR = join(ROOT, 'src', 'vendor', 'rea')
const MANIFEST = join(VENDOR, 'MANIFEST.json')
const UPSTREAM = join(ROOT, '..', 'dsh-rea', 'src')

/** 复用白名单：这两个文件由本插件自己实现，不搬运。 */
const EXCLUDED = new Set(['client/entry.ts', 'host/index.ts'])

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

async function main() {
  const write = process.argv.includes('--write')
  const actual = await hashTree(VENDOR)

  if (write) {
    const payload = { generatedAt: new Date().toISOString(), upstream: '../dsh-rea/src', files: actual }
    await writeFile(MANIFEST, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    console.log(`已写入 ${MANIFEST}：${Object.keys(actual).length} 个文件`)
    finish(NAME, { ok: true, summary: [`写入 ${Object.keys(actual).length} 个文件的哈希`] })
    return
  }

  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'))
  const expected = manifest.files ?? {}
  const issues = []

  for (const [file, hash] of Object.entries(actual)) {
    if (EXCLUDED.has(file)) issues.push(`白名单文件不应存在：${file}`)
    if (expected[file] === undefined) issues.push(`清单缺文件：${file}`)
    else if (expected[file] !== hash) issues.push(`内容被改动：${file}`)
  }
  for (const file of Object.keys(expected)) {
    if (actual[file] === undefined) issues.push(`清单有、目录没有：${file}`)
  }

  // 上游存在时才比对；CI 上没有上游是正常情况。
  const notes = []
  try {
    const upstream = await hashTree(UPSTREAM)
    for (const [file, hash] of Object.entries(actual)) {
      if (EXCLUDED.has(file)) continue
      const source = upstream[file] ?? upstream[file.replace(/^client\//, 'client/')]
      if (source === undefined) issues.push(`上游没有对应文件：${file}`)
      else if (source !== hash) issues.push(`与上游不一致：${file}`)
    }
    notes.push('已与本地上游 dsh-rea/src 比对')
  } catch {
    notes.push('未找到本地上游 dsh-rea/src，跳过上游比对')
  }

  if (issues.length) {
    console.error('✗ vendor 完整性失败：')
    for (const item of issues) console.error(`  - ${item}`)
    finish(NAME, { ok: false, issues })
    return
  }
  console.log(`✓ vendor 完整：${Object.keys(actual).length} 个文件`)
  finish(NAME, { ok: true, summary: [`${Object.keys(actual).length} 个文件未改动`], notes })
}

main().catch(error => {
  console.error(error)
  finish(NAME, { ok: false, issues: [String(error?.message ?? error)] })
})
