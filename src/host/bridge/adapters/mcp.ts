/**
 * MCP 传输（stdio，JSON-RPC 2.0）。
 *
 * 只做协议：解析帧、拼帧、把 `tools/call` 交给内核。策略一律在内核里判，
 * 适配器不做第二套判断——否则"界面能调、模型不能调"就会重现。
 *
 * 关闭语义采用"变哑 + 自退"：工具表清零并推送 `list_changed`，调用回
 * `BRIDGE_DISABLED`，`ping` 仍答（客户端不会误判服务器崩溃），空闲后退出。
 */

import { watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'

import type { BridgeOutcome } from '../../../shared/bridge.js'
import { bridgeEpoch } from '../epoch.js'
import { BEAT_INTERVAL_MS, type BridgeService } from '../service.js'

const PROTOCOL_VERSIONS = ['2025-06-18', '2024-11-05'] as const
const SERVER_NAME = 'des-design-bridge'

export interface McpIO {
  stdin: Readable
  stdout: Writable
  stderr?: Writable
}

export interface McpOptions {
  /** 空闲退出分钟数；缺省读设置。 */
  idleExitMinutes?: number
  /** 心跳间隔；测试可调小。 */
  beatIntervalMs?: number
  /** 是否监听设置变化并推送 `list_changed`。 */
  watchSettings?: boolean
}

type JsonRpcId = string | number | null

/** 工具表指纹：只比 `name` 与顺序，用来判断"要不要推 list_changed"。 */
function toolFingerprint(payload: { mcp: { tools: Array<{ name: string }> } }): string {
  return payload.mcp.tools.map(tool => tool.name).join('|')
}

interface Frame {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

function rpcResult(id: JsonRpcId, result: unknown): string {
  return JSON.stringify({ jsonrpc: '2.0', id, result })
}

/** JSON-RPC 错误帧；业务失败不走这里（走 `tools/call` 的 `isError`）。 */
function errorFrame(id: JsonRpcId, code: number, message: string, data?: unknown): string {
  const error: Record<string, unknown> = { code, message }
  if (data !== undefined) error.data = data
  return JSON.stringify({ jsonrpc: '2.0', id, error })
}

/** 业务错误码 → JSON-RPC 错误码；仅用于"处理器整体抛错"的兜底。 */
const APP_CODES: Record<string, number> = {
  BRIDGE_DISABLED: -32001,
  BRIDGE_DENIED: -32002,
  BRIDGE_TIMEOUT: -32003,
}

/** 能力结果 → MCP `tools/call` 的 result：文本永远是信封，模型读得到码与人话。 */function contentOf(outcome: BridgeOutcome): Record<string, unknown> {
  const text = JSON.stringify(
    outcome.ok
      ? { ok: true, data: outcome.data, meta: outcome.meta }
      : { ok: false, error: outcome.error, meta: outcome.meta },
  )
  return {
    content: [{ type: 'text', text }],
    ...(outcome.ok ? { structuredContent: outcome.data } : {}),
    isError: !outcome.ok,
    _meta: outcome.meta,
  }
}

function paramsOf(frame: Frame): Record<string, unknown> {
  return typeof frame.params === 'object' && frame.params !== null && !Array.isArray(frame.params)
    ? (frame.params as Record<string, unknown>)
    : {}
}

/**
 * 跑一个 stdio MCP 服务，直到 stdin 关闭 / 空闲超时 / 收到停止哨兵。
 *
 * @param service - 桥内核。
 * @param io - 三条流（测试可注入 PassThrough）。
 * @param options - 空闲与心跳可调，便于测试不等待真实分钟级。
 * @returns 进程退出码：0 正常，3 关闭态拒绝握手。
 */
export async function runMcpServer(service: BridgeService, io: McpIO, options: McpOptions = {}): Promise<number> {
  const settings = await service.settings()
  if (!settings.bridge.enabled) {
    io.stderr?.write('des-design bridge: 模型调用已关闭（BRIDGE_DISABLED）\n')
    return 3
  }

  const pid = process.pid
  let epoch = bridgeEpoch(settings.bridge)
  let idleMinutes = options.idleExitMinutes ?? settings.bridge.idleExitMinutes
  await service.beginSession(pid, epoch)

  const beatMs = options.beatIntervalMs ?? BEAT_INTERVAL_MS
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let beatTimer: ReturnType<typeof setInterval> | null = null
  let watcher: FSWatcher | null = null
  let debounce: ReturnType<typeof setTimeout> | null = null
  let closed = false
  // 启动时先记下当前工具表指纹，之后每次复核才有"变没变"的比较基准。
  let lastTools = toolFingerprint(await service.toolsPayload())
  let resolveExit: (code: number) => void = () => undefined
  const exit = new Promise<number>(resolve => {
    resolveExit = resolve
  })

  const write = (frame: string): void => {
    if (closed) return
    io.stdout.write(`${frame}\n`)
  }

  const shutdown = (code: number): void => {
    if (closed) return
    closed = true
    if (idleTimer !== null) clearTimeout(idleTimer)
    if (beatTimer !== null) clearInterval(beatTimer)
    if (debounce !== null) clearTimeout(debounce)
    watcher?.close()
    void service.endSession(pid).catch(() => undefined)
    io.stdin.pause()
    resolveExit(code)
  }

  const resetIdle = (): void => {
    if (idleTimer !== null) clearTimeout(idleTimer)
    idleTimer = setTimeout(() => shutdown(0), Math.max(1, idleMinutes) * 60 * 1000)
  }

  const pushTools = async (): Promise<void> => {
    const payload = await service.toolsPayload()
    lastTools = toolFingerprint(payload)
    write(JSON.stringify({
      jsonrpc: '2.0',
      method: 'notifications/tools/list_changed',
      params: { count: payload.mcp.tools.length },
    }))
  }

  /** 复核策略：工具集变了就推 `list_changed`，并刷新心跳里的 epoch。
   * 指纹必须存在进程内：`toolsPayload()` 每次现读设置，前后两次比不出变化。 */
  const refreshGate = async (): Promise<void> => {
    const next = await service.settings()
    epoch = bridgeEpoch(next.bridge)
    idleMinutes = next.bridge.idleExitMinutes
    const after = await service.toolsPayload()
    const gained = toolFingerprint(after) !== lastTools
    if (gained) await pushTools()
    await service.beatSession(pid, epoch).catch(() => undefined)
    resetIdle()
  }

  if (options.watchSettings !== false) {
    try {
      // 监听目录而不是文件：设置用 tmp + rename 替换，监听文件会在替换后失效。
      watcher = watch(service.dataDir, (_event, filename) => {
        const name = filename === null ? '' : String(filename)
        if (name !== '' && name !== 'settings.json' && !name.startsWith('settings.json.tmp')) return
        if (debounce !== null) clearTimeout(debounce)
        debounce = setTimeout(() => {
          void refreshGate().catch(() => undefined)
        }, 200)
      })
    } catch {
      // 监听失败不影响服务：每次调用前 policy 仍读盘复核，只是少了推送。
      watcher = null
    }
  }

  beatTimer = setInterval(() => {
    void service.beatSession(pid, epoch).catch(() => undefined)
    void service.stopRequested(pid).then(requested => {
      if (requested) shutdown(0)
    }).catch(() => undefined)
  }, beatMs)
  resetIdle()

  const handle = async (frame: Frame): Promise<void> => {
    const id = typeof frame.id === 'string' || typeof frame.id === 'number' ? frame.id : null
    const method = typeof frame.method === 'string' ? frame.method : ''
    if (method === '') {
      if (id !== null) write(errorFrame(id, -32600, '缺少 method'))
      return
    }
    if (method === 'initialize') {
      const params = paramsOf(frame)
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
      const protocolVersion = (PROTOCOL_VERSIONS as readonly string[]).includes(requested) ? requested : PROTOCOL_VERSIONS[0]
      write(rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: true }, logging: {} },
        serverInfo: { name: SERVER_NAME, version: service.version },
      }))
      return
    }
    if (method === 'notifications/initialized') {
      await service.readySession(pid, epoch)
      return
    }
    if (method === 'tools/list') {
      const payload = await service.toolsPayload()
      write(rpcResult(id, payload.mcp))
      return
    }
    if (method === 'tools/call') {
      const params = paramsOf(frame)
      const name = typeof params.name === 'string' ? params.name : ''
      if (name === '') {
        write(errorFrame(id, -32602, '缺少工具名 name'))
        return
      }
      const outcome = await service.invoke({
        tool: name,
        args: params.arguments,
        sessionId: `mcp:${pid}`,
      })
      write(rpcResult(id, contentOf(outcome)))
      return
    }
    if (method === 'ping') {
      write(rpcResult(id, {}))
      return
    }
    if (method.startsWith('notifications/')) return
    write(errorFrame(id, -32601, `未知方法：${method}`))
  }

  const onData = (chunk: Buffer | string): void => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    for (const line of text.split(/\r?\n/)) {
      if (line.trim() === '') continue
      let frame: Frame
      try {
        frame = JSON.parse(line) as Frame
      } catch {
        write(errorFrame(null, -32700, '不是合法 JSON'))
        continue
      }
      resetIdle()
      void handle(frame).catch(error => {
        const code = error instanceof Error && 'code' in error ? APP_CODES[String((error as { code: unknown }).code)] ?? -32603 : -32603
        const id = typeof frame.id === 'string' || typeof frame.id === 'number' ? frame.id : null
        write(errorFrame(id, code, error instanceof Error ? error.message : String(error)))
      })
    }
  }

  io.stdin.setEncoding('utf8')
  io.stdin.on('data', onData)
  io.stdin.on('end', () => shutdown(0))
  io.stdin.on('error', () => shutdown(0))
  io.stdout.on('error', () => shutdown(0))
  return await exit
}

/** 会话目录路径（测试与排障用；与 `PresenceStore` 同一处约定）。 */
function sessionDirOf(dataDir: string): string {
  return join(dataDir, 'bridge', 'sessions')
}
