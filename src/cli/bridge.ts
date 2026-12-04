/**
 * 桥命令行（`des-design bridge ...` 与 `lib/bridge.js` 共用）。
 *
 * 存在的意义有两个：CI 可以不起 GUI 就验证链路；人可以不装 MCP 客户端就
 * 用一行命令复现模型侧看到的回执。命令行**不允许绕闸**——关掉之后同样退出 3，
 * 否则"关闭"就有后门。
 */

import { readFile } from 'node:fs/promises'
import type { Writable } from 'node:stream'

import pkg from '../../package.json' with { type: 'json' }
import { BRIDGE_TOOLS, findBridgeTool, type BridgeOutcome } from '../shared/bridge.js'
import type { ErrorCode, StatusView } from '../shared/contract.js'
import { createOfflineEngine } from '../host/adapters/offline.js'
import { BridgeService } from '../host/bridge/service.js'
import { runMcpServer } from '../host/bridge/adapters/mcp.js'
import { bridgeEpoch } from '../host/bridge/epoch.js'
import { resolveConfig } from '../host/config.js'
import { readStatusView } from '../host/status.js'
import { ProjectService } from '../host/services/projects.js'
import { PptService } from '../host/services/ppt.js'
import { StationService } from '../host/services/stations.js'
import { SettingsStore } from '../host/services/settings-store.js'

const JSON_FLAGS = new Set(['json', 'utf8', 'confirm', 'stdio', 'help'])
const VALUE_FLAGS = new Set(['data-dir', 'args', 'args-file'])

interface Parsed {
  command: string
  positionals: string[]
  flags: Record<string, string | true>
  error: string | null
}

function parseArgs(argv: string[]): Parsed {
  const positionals: string[] = []
  const flags: Record<string, string | true> = {}
  let command = ''
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? ''
    if (token.startsWith('--')) {
      const name = token.slice(2)
      if (JSON_FLAGS.has(name)) {
        flags[name] = true
        continue
      }
      if (VALUE_FLAGS.has(name)) {
        const value = argv[index + 1]
        if (value === undefined) return { command, positionals, flags, error: `--${name} 缺少值` }
        flags[name] = value
        index += 1
        continue
      }
      return { command, positionals, flags, error: `未知参数：--${name}` }
    }
    if (command === '') command = token
    else positionals.push(token)
  }
  return { command, positionals, flags, error: null }
}

function exitFor(code: ErrorCode | undefined): number {
  if (code === 'BRIDGE_DISABLED') return 3
  if (code === 'BRIDGE_DENIED') return 4
  return code === undefined ? 0 : 5
}

/** `--json` 默认把非 ASCII 转义，避免 Windows 控制台编码把中文打坏。 */
function emit(value: unknown, json: boolean, utf8: boolean, out: Writable): void {
  const text = JSON.stringify(value, null, 2)
  const body = utf8 ? text : text.replace(/[\u007f-\uffff]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`)
  out.write(`${body}\n`)
}

function usage(out: Writable): void {
  out.write([
    'des-design bridge',
    '',
    '用法：bridge <command> [选项]',
    '命令：serve / list / describe / call / doctor',
    '选项：--json  --utf8  --confirm  --data-dir <dir>  --args <json>  --args-file <path>',
    '退出码：0 成功 / 2 用法 / 3 已关闭 / 4 策略拒绝 / 5 执行失败',
    '',
    '示例：bridge call des_design_info --json',
    '     bridge call des_design_project_create --args "{\\"title\\":\\"样张\\",\\"kind\\":\\"page\\",\\"confirm\\":true}" --confirm --json',
  ].join('\n') + '\n')
}

/**
 * 造一个不依赖 GUI 的桥服务。
 *
 * @param dataDir - 数据目录。
 * @param entryPath - `lib/bridge.js` 绝对路径（自检与片段生成要用）。
 */
function createCliBridge(dataDir: string, entryPath: string): BridgeService {
  const settings = new SettingsStore(dataDir)
  const engine = createOfflineEngine('CLI 未注入 PPT 引擎')
  const projects = new ProjectService(dataDir)
  const ppt = new PptService(dataDir, engine)
  const stations = new StationService(dataDir)
  const status = async (): Promise<StatusView> => readStatusView({
    services: { get: () => undefined },
    dataDir,
    capabilities: ['entry', 'status'],
    packageVersion: pkg.version,
  })
  return new BridgeService({
    dataDir,
    version: pkg.version,
    settings,
    projects,
    ppt,
    stations,
    status,
    engine: { ok: false, reason: 'CLI 未注入 PPT 引擎' },
    entryPath,
  })
}

/** 桥入口参数归一：空参数或首个参数是选项时，默认补 `serve`。 */
export function serveArgv(argv: string[]): string[] {
  if (argv.length === 0) return ['serve']
  return (argv[0] ?? '').startsWith('-') ? ['serve', ...argv] : argv
}

/**
 * 执行一条桥命令。
 *
 * @param argv - 不含 `bridge` 本身的参数。
 * @param fallbackDataDir - 未传 `--data-dir` 时使用。
 * @param options - 入口路径与输出流可注入，便于测试。
 * @returns 进程退出码。
 */
export async function runBridge(
  argv: string[],
  fallbackDataDir: string,
  options: { entryPath?: string; stdout?: Writable; stderr?: Writable } = {},
): Promise<number> {
  const out = options.stdout ?? process.stdout
  const err = options.stderr ?? process.stderr
  const parsed = parseArgs(argv)
  if (parsed.error !== null) {
    err.write(`${parsed.error}\n`)
    usage(err)
    return 2
  }
  if (parsed.flags.help === true || parsed.command === 'help' || parsed.command === '') {
    usage(out)
    return parsed.command === '' ? 2 : 0
  }

  const dataDir = typeof parsed.flags['data-dir'] === 'string' ? parsed.flags['data-dir'] : fallbackDataDir
  const entryPath = options.entryPath ?? process.argv[1] ?? ''
  const json = parsed.flags.json === true
  const utf8 = parsed.flags.utf8 === true
  const service = createCliBridge(dataDir, entryPath)

  if (parsed.command === 'serve') {
    return runMcpServer(service, { stdin: process.stdin, stdout: process.stdout, stderr: process.stderr })
  }

  if (parsed.command === 'list') {
    const settings = await service.settings()
    emit({
      ok: true,
      dataDir,
      enabled: settings.bridge.enabled,
      epoch: bridgeEpoch(settings.bridge),
      tools: service.toolViews(settings),
    }, json, utf8, out)
    return 0
  }

  if (parsed.command === 'describe') {
    const id = parsed.positionals[0] ?? ''
    const tool = findBridgeTool(id)
    if (tool === undefined) {
      err.write(`没有这个能力：${id || '(空)'}\n`)
      return 2
    }
    emit({ ok: true, tool }, json, utf8, out)
    return 0
  }

  if (parsed.command === 'call') {
    const id = parsed.positionals[0] ?? ''
    if (findBridgeTool(id) === undefined) {
      err.write(`没有这个能力：${id || '(空)'}\n`)
      return 2
    }
    let args: unknown = {}
    const argsFile = parsed.flags['args-file']
    const argsRaw = parsed.flags.args
    if (typeof argsFile === 'string') {
      try {
        args = JSON.parse(await readFile(argsFile, 'utf8'))
      } catch (error) {
        err.write(`读不到 --args-file：${error instanceof Error ? error.message : String(error)}\n`)
        return 2
      }
    } else if (typeof argsRaw === 'string') {
      try {
        args = JSON.parse(argsRaw)
      } catch {
        err.write('--args 不是合法 JSON\n')
        return 2
      }
    }
    const outcome: BridgeOutcome = await service.invoke({
      tool: id,
      args,
      ...(parsed.flags.confirm === true ? { confirm: true } : {}),
      sessionId: 'cli',
    })
    emit(outcome, json, utf8, out)
    return outcome.ok ? 0 : exitFor(outcome.error.code)
  }

  if (parsed.command === 'doctor') {
    const probe = await service.probe()
    const view = await service.view()
    const pruned = await service.pruneCalls(view.limits.logDays).catch(() => ({ removed: 0, bytesFreed: 0 }))
    emit({
      ok: probe.ok,
      dataDir,
      enabled: view.enabled,
      state: view.state,
      epoch: view.epoch,
      sessions: view.sessions,
      tools: view.tools.filter(tool => tool.effective).map(tool => tool.id),
      checks: probe.checks,
      reason: probe.reason,
      pruned,
      catalog: BRIDGE_TOOLS.length,
    }, json, utf8, out)
    return probe.ok ? 0 : 1
  }

  err.write(`未知命令：${parsed.command}\n`)
  usage(err)
  return 2
}
