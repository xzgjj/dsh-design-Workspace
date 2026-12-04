/**
 * 策略层（policy）：只有"能不能调"的判断，不做业务。
 *
 * 顺序固定：开关 → 能力存在 → 单项白名单 → 写类总闸 → confirm → 参数 schema。
 * `disabled` 必须排在最前：关掉之后任何参数错误都不该先暴露，
 * 否则模型会以为"改改参数就能过"，而事实是整条链路已停。
 */

import {
  BRIDGE_TOOL_ID_PATTERN,
  findBridgeTool,
  validateArgs,
  type BridgeFailure,
  type BridgeToolDescriptor,
} from '../../shared/bridge.js'
import type { PluginSettings } from '../../shared/settings.js'

export interface PolicyInput {
  settings: PluginSettings
  id: string
  args: unknown
  /** HTTP `POST /bridge/invoke` 的独立确认位；MCP 则写在参数里。 */
  confirm?: boolean
}

export type PolicyResult =
  | { ok: true; tool: BridgeToolDescriptor; args: Record<string, unknown> }
  | { ok: false; error: BridgeFailure }

function fail(code: BridgeFailure['code'], message: string, hint: string, details?: unknown): PolicyResult {
  return { ok: false, error: { code, message, hint, ...(details === undefined ? {} : { details }) } }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 判定一次调用是否允许，并给出校验后的参数。
 *
 * @param input - 当前设置、工具 id、原始参数与可选确认位。
 * @returns 允许时带描述符与补好默认值的参数；拒绝时带码、人话与下一步。
 */
/** 前四道闸：开关 → 存在 → 单项 → 写类总闸。返回描述符或第一个拒绝理由。 */
function gateOf(input: PolicyInput): { tool: BridgeToolDescriptor } | { error: BridgeFailure } {
  if (!input.settings.bridge.enabled) {
    return { error: { code: 'BRIDGE_DISABLED', message: '模型调用已关闭', hint: '在「设置 → 状态检测 → 外部接入」打开总开关后重试' } }
  }
  const tool = BRIDGE_TOOL_ID_PATTERN.test(input.id) ? findBridgeTool(input.id) : undefined
  if (tool === undefined) {
    return { error: { code: 'OP_UNSUPPORTED', message: `没有这个能力：${input.id}`, hint: '先调用 tools/list 或 CLI 的 list 确认 id' } }
  }
  if (input.settings.bridge.allow[tool.id] !== true) {
    return { error: { code: 'BRIDGE_DENIED', message: `该能力未被允许：${tool.id}`, hint: '在「权限」里打开这一项' } }
  }
  if (tool.risk === 'write' && !input.settings.bridge.allowWrite) {
    return { error: { code: 'BRIDGE_DENIED', message: '写类总闸未开', hint: '先在「权限」里打开「写类总闸」' } }
  }
  return { tool }
}

/** 把独立确认位（HTTP）折进参数，再判"写类是否显式确认"。 */
function withConfirm(tool: BridgeToolDescriptor, args: unknown, confirm: boolean | undefined): unknown {
  const raw = isRecord(args) ? { ...args } : args
  if (tool.risk === 'write' && confirm === true && isRecord(raw) && raw.confirm === undefined) raw.confirm = true
  return raw
}

/**
 * 判定一次调用是否允许，并给出校验后的参数。
 *
 * @param input - 当前设置、工具 id、原始参数与可选确认位。
 * @returns 允许时带描述符与补好默认值的参数；拒绝时带码、人话与下一步。
 */
export function decidePolicy(input: PolicyInput): PolicyResult {
  const gate = gateOf(input)
  if ('error' in gate) return { ok: false, error: gate.error }
  const raw = withConfirm(gate.tool, input.args, input.confirm)
  if (gate.tool.risk === 'write' && !(isRecord(raw) && raw.confirm === true)) {
    return fail('BRIDGE_DENIED', '写入需要显式确认（confirm:true）', '在参数里加 "confirm": true；只读能力不需要')
  }
  const checked = validateArgs(gate.tool.inputSchema, raw)
  if (!checked.ok) {
    return fail('BAD_REQUEST', `参数 ${checked.issue.path === '' ? '整体' : checked.issue.path}：${checked.issue.message}`, '按工具 schema 修改参数；界面上会高亮对应输入框', {
      path: checked.issue.path,
    })
  }
  return { ok: true, tool: gate.tool, args: checked.value }
}

