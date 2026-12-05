#!/usr/bin/env node
/**
 * 运维 CLI：doctor / verify / migrate / gc / list。
 *
 * 只读写 `$DSH_HOME/des-design`，不改全局环境；所有命令返回退出码，
 * 失败信息写到 stderr，脚本与人工都能用。
 */

import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import pkg from '../../package.json' with { type: 'json' }
import { resolveConfig, resolveDshHome } from '../host/config.js'
import { countIndex, listIndex } from '../host/repository/index-repo.js'
import { gcDataDir } from '../host/storage/gc.js'
import { migrateSources } from '../host/services/migrate.js'
import { createEngine } from '../host/adapters/engine.js'
import { runTrace } from './trace.js'
import { runBridge } from './bridge.js'
import { runPpt01 } from './ppt01.js'

const COMMANDS = ['doctor', 'verify', 'migrate', 'gc', 'list'] as const
type Command = (typeof COMMANDS)[number]

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2)) // ci-allow: CLI 输出边界
}

async function doctor(dataDir: string, dshHome: string): Promise<number> {
  const issues: string[] = []
  let writable = false
  try {
    await mkdir(dataDir, { recursive: true })
    const probe = join(dataDir, '.doctor.tmp')
    await writeFile(probe, 'ok', 'utf8')
    await rm(probe, { force: true })
    writable = true
  } catch {
    issues.push(`数据目录不可写：${dataDir}`)
  }
  const count = await countIndex(dataDir)
  const legacy = await exists(join(dshHome, 'plugins', 'dsh-ppt', 'projects.jsonl'))
  const library = await exists(join(dshHome, 'guizang-design', 'library.json'))
  const probe = await createEngine().probe()
  print({
    ok: writable,
    dataDir,
    dshHome,
    packageVersion: pkg.version,
    projects: count,
    sources: { dshPpt: legacy, guizangDesign: library },
    engine: probe.ok ? `ok ${probe.packageVersion ?? ''}`.trim() : `not-connected: ${probe.reason ?? ''}`.trim(),
    issues,
  })
  return writable ? 0 : 1
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function verify(dataDir: string): Promise<number> {
  const count = await countIndex(dataDir)
  const page = await listIndex({ dataDir, limit: 200 })
  const issues: string[] = []
  if (page.items.length !== Math.min(count, 200)) issues.push('索引条目数与列表不一致')
  print({ ok: issues.length === 0, dataDir, projects: count, issues })
  return issues.length === 0 ? 0 : 1
}

function usage(): void {
  console.log([ // ci-allow: CLI 帮助输出
    'des-design CLI',
    '',
    '用法：des-design <command> [dataDir]',
    `命令：${COMMANDS.join(' / ')} / trace / bridge`,
    'trace 子命令：tail / stats / export；参数见 docs/CLI.md。',
    'ppt01 子命令：frames / check / themes ls|add|rm；参数见 docs/CLI.md。',
    'bridge 子命令：serve / list / describe / call / doctor；参数见 docs/CLI.md。',
    'dataDir 省略时使用 $DSH_HOME/des-design（DSH_HOME 缺省 ~/.dsh）。',
    '示例：des-design doctor',
    '     des-design migrate D:/tmp/des-design-data',
  ].join('\n'))
}

async function runCommand(command: Command, dataDir: string, dshHome: string): Promise<number> {
  if (command === 'doctor') return doctor(dataDir, dshHome)
  if (command === 'verify') return verify(dataDir)
  if (command === 'migrate') {
    const report = await migrateSources(dataDir, dshHome)
    print(report)
    return report.failed === 0 ? 0 : 1
  }
  if (command === 'gc') {
    print(await gcDataDir(dataDir))
    return 0
  }
  const page = await listIndex({ dataDir, limit: 200 })
  print({ total: page.items.length, nextCursor: page.nextCursor, items: page.items })
  return 0
}

async function main(argv: string[]): Promise<number> {
  const raw = argv[0] ?? 'doctor'
  if (raw === '--help' || raw === '-h' || raw === 'help') {
    usage()
    return 0
  }
  if (raw === 'trace') return runTrace(argv.slice(1), resolveConfig(undefined).dataDir)
  if (raw === 'ppt01') return runPpt01(argv.slice(1), resolveConfig(undefined).dataDir)
  if (raw === 'bridge') return runBridge(argv.slice(1), resolveConfig(undefined).dataDir)
  const command = raw as Command
  const dataDir = argv[1] ?? resolveConfig(undefined).dataDir
  const dshHome = resolveDshHome()
  if (!COMMANDS.includes(command)) {
    console.error(`未知命令：${command}；可用：${COMMANDS.join(' / ')} / trace / ppt01 / bridge`) // ci-allow: CLI 错误输出
    return 2
  }
  return runCommand(command, dataDir, dshHome)
}

const argv = process.argv.slice(2)
main(argv).then(code => process.exit(code)).catch(error => {
  console.error(`[des-design] ${error instanceof Error ? error.message : String(error)}`) // ci-allow: CLI 顶层错误边界
  process.exit(1)
})

