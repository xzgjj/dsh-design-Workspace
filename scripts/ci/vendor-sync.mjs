#!/usr/bin/env node
/**
 * vendor 同步器：把上游 `dsh-rea/src` 的 client / host / shared 源码原样搬进
 * `src/vendor/rea/`，并重写 `MANIFEST.json`。
 *
 * 只做"搬运 + 白名单裁剪"，不做任何改写：
 * 1. 只同步 `client` / `host` / `shared` 三个目录；
 * 2. 跳过 `*.test.ts`（上游测试属于上游 CI，本插件只锁自己的测试）；
 * 3. 跳过 `client/entry.ts` 与 `host/index.ts`（这两个入口由本插件自己实现）；
 * 4. 删除上游已不存在、但本地仍留着的旧文件，避免死代码堆积。
 *
 * 用法：
 *   node scripts/ci/vendor-sync.mjs            # 同步并重写 MANIFEST
 *   node scripts/ci/vendor-sync.mjs --dry-run  # 只报告差异，不动文件
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { promisify } from 'node:util'
import { finish, ROOT } from './lib/common.mjs'

const NAME = 'vendor-sync'
const VENDOR = join(ROOT, 'src', 'vendor', 'rea')
const UPSTREAM = join(ROOT, '..', 'dsh-rea', 'src')
const UPSTREAM_REPO = join(ROOT, '..', 'dsh-rea')
const MANIFEST = join(VENDOR, 'MANIFEST.json')

/** 同步范围：只搬实现目录，不搬上游 CLI 与测试。 */
const DIRS = ['client', 'host', 'shared']

/** 由本插件自己实现的入口，不搬运。 */
const EXCLUDED = new Set(['client/entry.ts', 'host/index.ts'])

const run = promisify(execFile)

/** 递归列出上游要同步的文件（相对路径统一 `/`）。 */
async function upstreamFiles() {
  const files = []
  for (const dir of DIRS) {
    const entries = await readdir(join(UPSTREAM, dir), { recursive: true, withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.ts') || entry.name.endsWith('.test.ts')) continue
      const path = relative(UPSTREAM, join(entry.parentPath ?? entry.path, entry.name)).split('\\').join('/')
      if (EXCLUDED.has(path)) continue
      files.push(path)
    }
  }
  return files.sort()
}

/** 本地 vendor 目录里现有的实现文件（排除 MANIFEST）。 */
async function vendorFiles() {
  const entries = await readdir(VENDOR, { recursive: true, withFileTypes: true })
  return entries
    .filter(entry => entry.isFile() && entry.name.endsWith('.ts'))
    .map(entry => relative(VENDOR, join(entry.parentPath ?? entry.path, entry.name)).split('\\').join('/'))
    .sort()
}

/** 文件 sha256。 */
async function hashOf(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex')
}

/** 上游 HEAD 与工作区状态；拿不到就记 null，由完整性门禁按"无上游"处理。 */
async function upstreamState() {
  try {
    const { stdout: head } = await run('git', ['-C', UPSTREAM_REPO, 'rev-parse', 'HEAD'])
    const { stdout: status } = await run('git', ['-C', UPSTREAM_REPO, 'status', '--porcelain'])
    return { head: head.trim(), dirty: status.trim() !== '' }
  } catch {
    return { head: null, dirty: null }
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const wanted = await upstreamFiles()
  const present = await vendorFiles()
  const added = wanted.filter(file => !present.includes(file))
  const removed = present.filter(file => !wanted.includes(file))

  if (!dryRun) {
    for (const file of wanted) {
      const target = join(VENDOR, file)
      await mkdir(dirname(target), { recursive: true })
      await copyFile(join(UPSTREAM, file), target)
    }
    for (const file of removed) await rm(join(VENDOR, file))
  }

  const files = {}
  for (const file of wanted) {
    files[file] = dryRun ? '<dry-run>' : await hashOf(join(VENDOR, file))
  }
  const state = dryRun ? { head: null, dirty: null } : await upstreamState()

  if (!dryRun) {
    const payload = {
      generatedAt: new Date().toISOString(),
      upstream: '../dsh-rea/src',
      upstreamCommit: state.head,
      upstreamDirty: state.dirty,
      files,
    }
    await writeFile(MANIFEST, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  }

  finish(NAME, {
    ok: true,
    summary: [
      `${dryRun ? '预演' : '已同步'} ${wanted.length} 个文件；新增 ${added.length}，删除 ${removed.length}`,
      `上游基线 ${state.head === null ? 'unknown' : state.head.slice(0, 7)}${state.dirty === true ? '（工作区有未提交改动）' : ''}`,
    ],
    notes: [
      ...added.map(file => `新增 ${file}`),
      ...removed.map(file => `删除 ${file}`),
    ],
  })
}

main().catch(error => {
  console.error(error)
  finish(NAME, { ok: false, issues: [String(error?.message ?? error)] })
})
