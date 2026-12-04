/**
 * 单次调用内核（invoke）：策略 → 名额 → 计时 → 截断 → 记录。
 *
 * 三条传输（MCP / CLI / 设置页）都调这一个函数，差别只在"谁传 sessionId"。
 * 因此不存在"界面能过、模型被拒"的分叉；失败也是返回值，不向调用方抛。
 */

import {
  findBridgeTool,
  type BridgeCallView,
  type BridgeFailure,
  type BridgeMeta,
  type BridgeOutcome,
} from '../../shared/bridge.js'
import type { PluginSettings } from '../../shared/settings.js'
import { DesDesignError } from '../errors.js'
import type { Executor } from './catalog.js'
import { failureOf, hintFor, Limiter, withDeadline } from './kernel.js'
import { decidePolicy } from './policy.js'

const TOOL_TIMEOUT_CAP = 120000

export interface InvokeRequest {
  tool: string
  args?: unknown
  confirm?: boolean
  sessionId?: string
}

/** 内核外部需要提供的端口；测试可传替身，不必起 HTTP。 */
export interface InvokePorts {
  now(): number
  version: string
  settings(): Promise<PluginSettings>
  executors: Map<string, Executor>
  readLimiter: Limiter
  writeLimiter: Limiter
  log(entry: BridgeCallView): Promise<void>
  note(sessionId: string, tool: string): Promise<void>
}

function entryOf(input: {
  at: number
  sessionId: string
  tool: string
  risk: BridgeCallView['risk']
  ok: boolean
  code: BridgeCallView['code']
  durationMs: number
  truncated: boolean
  bytes: number
  args: unknown
  preview: string | null
}): BridgeCallView {
  return { ...input }
}

/** 结果超过上限时只留前缀 + 说明；模型据此自行缩小 limit。 */
function truncateOf(data: unknown, settings: PluginSettings): { out: unknown; text: string; bytes: number; truncated: boolean } {
  const text = JSON.stringify(data) ?? 'null'
  const bytes = Buffer.byteLength(text, 'utf8')
  const limit = settings.bridge.maxResultBytes
  if (bytes <= limit) return { out: data, text, bytes, truncated: false }
  return {
    out: {
      truncated: true,
      limitBytes: limit,
      note: '结果超过上限，已截断；请缩小 limit 或调大 maxResultBytes。',
      preview: text.slice(0, Math.max(limit - 120, 256)),
    },
    text,
    bytes,
    truncated: true,
  }
}

/** 执行一次并写记录；成功/失败都落一条，界面与模型看到同一件事。 */
async function runExecutor(
  ports: InvokePorts,
  tool: { id: string; risk: BridgeCallView['risk']; timeoutMs: number },
  args: Record<string, unknown>,
  sessionId: string,
  settings: PluginSettings,
  startedAt: number,
): Promise<BridgeOutcome> {
  const executor = ports.executors.get(tool.id)
  const meta = (truncated = false): BridgeMeta => ({
    durationMs: ports.now() - startedAt,
    sessionId,
    truncated,
    bridgeVersion: ports.version,
  })
  if (executor === undefined) {
    const error: BridgeFailure = { code: 'OP_UNSUPPORTED', message: `没有执行器：${tool.id}`, hint: hintFor('OP_UNSUPPORTED') }
    return { ok: false, error, meta: meta() }
  }

  const release = await (tool.risk === 'write' ? ports.writeLimiter : ports.readLimiter).acquire()
  const controller = new AbortController()
  const timeoutMs = Math.min(tool.timeoutMs, settings.bridge.timeoutMs, TOOL_TIMEOUT_CAP)
  const timer = setTimeout(() => {
    controller.abort(new DesDesignError('BRIDGE_TIMEOUT', `超过 ${timeoutMs}ms 未完成`))
  }, timeoutMs)
  try {
    const data = await withDeadline(executor(args, { sessionId, signal: controller.signal }), controller.signal)
    const result = truncateOf(data, settings)
    await ports.log(entryOf({
      at: startedAt, sessionId, tool: tool.id, risk: tool.risk, ok: true, code: null,
      durationMs: ports.now() - startedAt, truncated: result.truncated, bytes: result.bytes,
      args, preview: result.text.slice(0, 400),
    }))
    await ports.note(sessionId, tool.id)
    return { ok: true, data: result.out, meta: meta(result.truncated) }
  } catch (error) {
    const failure = failureOf(error)
    await ports.log(entryOf({
      at: startedAt, sessionId, tool: tool.id, risk: tool.risk, ok: false, code: failure.code,
      durationMs: ports.now() - startedAt, truncated: false, bytes: 0, args, preview: null,
    }))
    await ports.note(sessionId, tool.id)
    return { ok: false, error: failure, meta: meta() }
  } finally {
    clearTimeout(timer)
    release()
  }
}

/**
 * 调用一次能力。
 *
 * @param ports - 设置、执行器、记录与计时端口。
 * @param request - 工具 id、参数、可选确认位与会话标识。
 */
export async function invokeCore(ports: InvokePorts, request: InvokeRequest): Promise<BridgeOutcome> {
  const startedAt = ports.now()
  const sessionId = request.sessionId ?? 'ui'
  const settings = await ports.settings()
  const decision = decidePolicy({ settings, id: request.tool, args: request.args, confirm: request.confirm })
  if (!decision.ok) {
    await ports.log(entryOf({
      at: startedAt, sessionId, tool: request.tool, risk: findBridgeTool(request.tool)?.risk ?? 'read',
      ok: false, code: decision.error.code, durationMs: ports.now() - startedAt,
      truncated: false, bytes: 0, args: request.args ?? null, preview: null,
    }))
    return { ok: false, error: decision.error, meta: { durationMs: ports.now() - startedAt, sessionId, truncated: false, bridgeVersion: ports.version } }
  }
  return await runExecutor(ports, decision.tool, decision.args, sessionId, settings, startedAt)
}
