/**
 * 模型调用桥（Model Bridge）的契约层。
 *
 * 只放纯数据与纯函数：工具描述符、参数 schema 校验、状态派生、
 * MCP 工具形状转换。没有文件、进程、HTTP、React —— 传输层与界面
 * 都从这里取同一份事实，避免"界面看到的"与"模型看到的"漂移。
 */

import type { ErrorCode } from './contract.js'

/** 工具 id 形状：前缀保证混合工具表里可溯源，总长 ≤64（MCP 工具名约束）。 */
export const BRIDGE_TOOL_ID_PATTERN = /^des_design_[a-z0-9_]{1,48}$/

/** 能力风险：只读直接放行；写入要过总闸与 confirm。 */
export type BridgeRisk = 'read' | 'write'

/** 传输方式；v1 只有 stdio，字段留着给端口方案。 */
export const BRIDGE_TRANSPORTS = ['stdio'] as const
export type BridgeTransport = (typeof BRIDGE_TRANSPORTS)[number]

/** 允许的 JSON Schema 子集：够表达参数，也能纯函数校验。 */
export interface JsonSchemaProp {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object'
  description: string
  enum?: readonly string[]
  minimum?: number
  maximum?: number
  maxLength?: number
  /** 字符串正则；仅用于 id 一类短标识。 */
  pattern?: string
  /** 数组元素形状。 */
  items?: JsonSchemaProp
  /** `type:'object'` 且允许任意键时置 true；否则按空对象处理。 */
  freeform?: boolean
  default?: unknown
}

export interface JsonSchemaObject {
  type: 'object'
  properties: Record<string, JsonSchemaProp>
  required?: readonly string[]
  /** 一律强制 false：防止模型塞私货。 */
  additionalProperties?: false
}

/** MCP 工具注解：权限层与客户端都能读懂风险，不用猜我们的自定义字段。 */
export interface BridgeAnnotations {
  readOnlyHint: boolean
  destructiveHint: boolean
  idempotentHint: boolean
  openWorldHint: boolean
}

export interface BridgeToolDescriptor {
  id: string
  title: string
  /** 给模型的一句话（≤120 字）。 */
  summary: string
  /** 什么时候该调；拼进 MCP description。 */
  whenToUse: string
  risk: BridgeRisk
  idempotent: boolean
  timeoutMs: number
  inputSchema: JsonSchemaObject
  outputSchema?: JsonSchemaObject
  annotations: BridgeAnnotations
  /** 界面占位与文档示例；必须能通过自身 schema 校验。 */
  example: Record<string, unknown>
}

/** 空对象 schema：无参数工具用它，拒绝任何多余键。 */
const NO_ARGS: JsonSchemaObject = { type: 'object', properties: {}, required: [], additionalProperties: false }

export const BRIDGE_TOOLS: readonly BridgeToolDescriptor[] = [
  {
    id: 'des_design_info',
    title: '桥与插件状态',
    summary: '读取插件版本、契约版本、数据目录、能力表、引擎探测与桥自身状态；不产生副作用。',
    whenToUse: '第一次连接、排查"到底通没通"时先调它；结果里的 bridge.tools 是当前真正暴露给模型的能力数。',
    risk: 'read',
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: NO_ARGS,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    example: {},
  },
  {
    id: 'des_design_echo',
    title: '回显测试',
    summary: '原样回显传入的 message 与 payload，并给出会话 id、到达时间与实际延时；用于区分"传输坏"与"业务坏"。',
    whenToUse: '联通性自检；info 能通但某个业务工具失败时，用它确认问题不在传输层。',
    risk: 'read',
    idempotent: true,
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      properties: {
        message: { type: 'string', description: '任意一句话，最长 500 字', maxLength: 500, default: 'ping' },
        payload: { type: 'object', description: '任意 JSON 对象，原样回显', freeform: true },
        delayMs: { type: 'integer', description: '人为延时，用于观察超时行为', minimum: 0, maximum: 2000, default: 0 },
      },
      required: [],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    example: { message: 'hello from model', payload: { round: 1 }, delayMs: 0 },
  },
  {
    id: 'des_design_projects_list',
    title: '工程列表',
    summary: '按索引列出工程（只含摘要，不含正文）；支持 limit 与 cursor。',
    whenToUse: '需要知道有哪些工程、或要拿一个 id 去调 project_get / project_export 时先调它。',
    risk: 'read',
    idempotent: true,
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', description: '返回条数，1..200', minimum: 1, maximum: 200, default: 20 },
        cursor: { type: 'string', description: '上一页的 nextCursor，首页留空', maxLength: 200 },
      },
      required: [],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    example: { limit: 20 },
  },
  {
    id: 'des_design_project_get',
    title: '工程详情',
    summary: '按 id 读工程元信息与修订号；include=summary 时附带页数与素材数，不返回大段正文。',
    whenToUse: '已知 id、要确认 revision 或工程类型时；不要用它拉全文内容。',
    risk: 'read',
    idempotent: true,
    timeoutMs: 10000,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '工程 id，形如 des-abcdef', maxLength: 40, pattern: '^des-[a-z0-9]{6,32}$' },
        include: { type: 'string', description: 'meta（默认）或 summary', enum: ['meta', 'summary'], default: 'meta' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    example: { id: 'des-abcdef', include: 'meta' },
  },
  {
    id: 'des_design_styles_list',
    title: 'PPT 样式目录',
    summary: '读引擎的主题 / 蓝图 / 范本清单；引擎未接通时返回 available=false 与原因，不报错。',
    whenToUse: '需要挑主题或确认引擎是否就绪时；这是"引擎能力"，不是业务数据。',
    risk: 'read',
    idempotent: true,
    timeoutMs: 10000,
    inputSchema: NO_ARGS,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    example: {},
  },
  {
    id: 'des_design_project_create',
    title: '新建工程',
    summary: '新建空白工程（ppt / page / card / text），返回 id 与初始修订号。写入类，必须 confirm:true。',
    whenToUse: '联调写入链路、或确实需要生成一个空工程时；不要用它批量造数据。',
    risk: 'write',
    idempotent: false,
    timeoutMs: 15000,
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '工程标题，1..80 字', maxLength: 80 },
        kind: { type: 'string', description: '工程类型', enum: ['ppt', 'page', 'card', 'text'] },
        aspect: { type: 'string', description: '画幅；页/卡片工位不传则用默认', enum: ['16:9', '4:5', '1:1'] },
        confirm: { type: 'boolean', description: '确认写入；缺省或 false 会被策略层拒绝', default: false },
      },
      required: ['title', 'kind', 'confirm'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    example: { title: '联调样张', kind: 'page', aspect: '16:9', confirm: true },
  },
  {
    id: 'des_design_project_export',
    title: '导出工程',
    summary: '把工程导出到默认 exports 或指定的绝对目录，返回产物文件清单与字节数。写入类，必须 confirm:true。',
    whenToUse: '验证"出稿"链路时；PPT 走引擎产物，网页/卡片/文字走载荷直出。',
    risk: 'write',
    idempotent: false,
    timeoutMs: 60000,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '工程 id', maxLength: 40, pattern: '^des-[a-z0-9]{6,32}$' },
        dest: { type: 'string', description: '可选：绝对目录；留空写工程自己的 exports', maxLength: 400 },
        confirm: { type: 'boolean', description: '确认写入；缺省或 false 会被策略层拒绝', default: false },
      },
      required: ['id', 'confirm'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    example: { id: 'des-abcdef', confirm: true },
  },
]

/** 按 id 取描述符；未知返回 undefined。 */
export function findBridgeTool(id: string): BridgeToolDescriptor | undefined {
  return BRIDGE_TOOLS.find(tool => tool.id === id)
}

/** 缺省允许表：只读默认放行，写入默认禁止。新增工具按 risk 取默认。 */
export function defaultBridgeAllow(tools: readonly BridgeToolDescriptor[] = BRIDGE_TOOLS): Record<string, boolean> {
  return Object.fromEntries(tools.map(tool => [tool.id, tool.risk === 'read']))
}

/** 生效判定：总开关 + 单项 + 写类总闸三者同时满足。 */
export function isToolEffective(id: string, risk: BridgeRisk, allow: Record<string, boolean>, allowWrite: boolean, enabled: boolean): boolean {
  if (!enabled) return false
  if (allow[id] !== true) return false
  return risk === 'read' || allowWrite
}

/** 参数校验结果；失败时 `path` 指向第一个不合法的位置。 */
export interface ArgIssue {
  path: string
  message: string
}

export type ArgResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; issue: ArgIssue }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 字符串规则：先类型，再长度 / 形状 / 枚举；顺序固定，报第一个错。 */
function checkString(prop: JsonSchemaProp, value: unknown, path: string): ArgIssue | null {
  if (typeof value !== 'string') return { path, message: '必须是字符串' }
  if (prop.maxLength !== undefined && value.length > prop.maxLength) return { path, message: `超过 ${prop.maxLength} 字` }
  if (prop.pattern !== undefined && !new RegExp(prop.pattern).test(value)) return { path, message: `不符合形状 ${prop.pattern}` }
  if (prop.enum !== undefined && !prop.enum.includes(value)) return { path, message: `只允许 ${prop.enum.join(' / ')}` }
  return null
}

/** 数字规则：整数优先判十进制，再判上下界。 */
function checkNumber(prop: JsonSchemaProp, value: unknown, path: string): ArgIssue | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return { path, message: '必须是数字' }
  if (prop.type === 'integer' && !Number.isInteger(value)) return { path, message: '必须是整数' }
  if (prop.minimum !== undefined && value < prop.minimum) return { path, message: `不得小于 ${prop.minimum}` }
  if (prop.maximum !== undefined && value > prop.maximum) return { path, message: `不得大于 ${prop.maximum}` }
  return null
}

/** 数组规则：逐项递归，`path` 带上标方便模型定位。 */
function checkArray(prop: JsonSchemaProp, value: unknown, path: string): ArgIssue | null {
  if (!Array.isArray(value)) return { path, message: '必须是数组' }
  if (prop.items === undefined) return null
  for (let index = 0; index < value.length; index += 1) {
    const issue = checkProp(prop.items, value[index], `${path}[${index}]`)
    if (issue !== null) return issue
  }
  return null
}

/** 对象规则：只接受空对象，除非显式标记 `freeform`。 */
function checkObject(prop: JsonSchemaProp, value: unknown, path: string): ArgIssue | null {
  if (!isPlainObject(value)) return { path, message: '必须是 JSON 对象' }
  if (prop.freeform === true) return null
  if (Object.keys(value).length > 0) return { path, message: '不接受任何键' }
  return null
}

/** 单字段分派：按 `type` 交给对应规则，保证校验口径只有一份。 */
function checkProp(prop: JsonSchemaProp, value: unknown, path: string): ArgIssue | null {
  switch (prop.type) {
    case 'string': return checkString(prop, value, path)
    case 'boolean': return typeof value === 'boolean' ? null : { path, message: '必须是布尔值' }
    case 'number':
    case 'integer': return checkNumber(prop, value, path)
    case 'array': return checkArray(prop, value, path)
    default: return checkObject(prop, value, path)
  }
}

/**
 * 校验并补默认值。
 *
 * 规则：未知键直接拒绝（`additionalProperties:false` 强制）；缺省键若 schema
 * 给了 `default` 就补上，其余保持缺失。返回的新对象与入参不共享引用。
 */
export function validateArgs(schema: JsonSchemaObject, raw: unknown): ArgResult {
  const args = raw === undefined ? {} : raw
  if (!isPlainObject(args)) return { ok: false, issue: { path: '', message: '参数必须是 JSON 对象' } }
  const properties = schema.properties
  for (const key of Object.keys(args)) {
    if (!Object.hasOwn(properties, key)) return { ok: false, issue: { path: key, message: '未知参数' } }
  }
  for (const key of schema.required ?? []) {
    if (!Object.hasOwn(args, key)) return { ok: false, issue: { path: key, message: '缺少必填参数' } }
  }
  const value: Record<string, unknown> = {}
  for (const [key, prop] of Object.entries(properties)) {
    const present = Object.hasOwn(args, key)
    const current = present ? args[key] : prop.default
    if (current === undefined) continue
    const issue = checkProp(prop, current, key)
    if (issue !== null) return { ok: false, issue }
    value[key] = current
  }
  return { ok: true, value }
}

/** MCP 形状的工具定义（按 id 升序，保证 tools/list 可哈希）。 */
export interface McpToolDefinition {
  name: string
  description: string
  inputSchema: JsonSchemaObject
  outputSchema?: JsonSchemaObject
  annotations: BridgeAnnotations
}

export function toMcpTools(tools: readonly BridgeToolDescriptor[]): McpToolDefinition[] {
  return [...tools]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(tool => ({
      name: tool.id,
      description: `${tool.summary}\n调用时机：${tool.whenToUse}`,
      inputSchema: tool.inputSchema,
      ...(tool.outputSchema === undefined ? {} : { outputSchema: tool.outputSchema }),
      annotations: { ...tool.annotations },
    }))
}

/** 桥的全局状态；与界面状态灯一一对应。 */
export type BridgeState = 'off' | 'armed' | 'live' | 'degraded' | 'broken'

export interface BridgeStateInput {
  enabled: boolean
  /** 上次自检结果；`null`/`undefined` 表示还没自检，按"未知放行"处理。 */
  probeOk?: boolean | null
  live: number
  /** 心跳正常、但 epoch 落后的会话数。 */
  lagging?: number
}

/** 状态派生：顺序固定，stale/foreign 不影响全局态（不因残留文件把主状态染红）。 */
export function deriveBridgeState(input: BridgeStateInput): BridgeState {
  if (!input.enabled) return 'off'
  if (input.probeOk === false) return 'broken'
  if (input.live > 0 && (input.lagging ?? 0) > 0) return 'degraded'
  if (input.live > 0) return 'live'
  return 'armed'
}

/** 一次调用的元信息；MCP 的 `_meta` 与 HTTP 信封共用。 */
export interface BridgeMeta {
  durationMs: number
  sessionId: string
  truncated: boolean
  bridgeVersion: string
}

export interface BridgeFailure {
  code: ErrorCode
  message: string
  /** 一句"下一步"，给界面与模型都能用。 */
  hint?: string
  details?: unknown
}

export type BridgeOutcome =
  | { ok: true; data: unknown; meta: BridgeMeta }
  | { ok: false; error: BridgeFailure; meta: BridgeMeta }

/** 会话态：`starting` 只在握手前短暂出现；`lagging` 表示策略未刷新。 */
export type BridgeSessionState = 'starting' | 'ready' | 'lagging' | 'stale' | 'foreign' | 'stopping'

export interface BridgeSessionView {
  pid: number
  sessionId: string
  state: BridgeSessionState
  transport: BridgeTransport
  startedAt: number
  lastBeatAt: number
  calls: number
  lastTool: string | null
  epoch: string
  dataDir: string
}

/** 一次调用的记录；模型看到的回执与界面「调用记录」是同一份。 */
export interface BridgeCallView {
  at: number
  sessionId: string
  tool: string
  risk: BridgeRisk
  ok: boolean
  code: ErrorCode | null
  durationMs: number
  truncated: boolean
  bytes: number
  args: unknown
  preview: string | null
}

/** 界面用的一项能力：既有策略结果，也有依赖提示。 */
export interface BridgeToolView {
  id: string
  title: string
  summary: string
  risk: BridgeRisk
  allowed: boolean
  effective: boolean
  timeoutMs: number
  /** 依赖缺失时的原因（如引擎未接通）；不是错误，只是降级提示。 */
  dependency: string | null
}

export interface ProbeChecks {
  settings: boolean
  catalog: boolean
  dataDir: boolean
  cli: boolean
  node: boolean
  nodeVersion: string
  libraryEntry: string | null
}

export interface BridgeProbeView {
  ok: boolean
  checks: ProbeChecks
  reason: string | null
}

export interface BridgeView {
  enabled: boolean
  transport: BridgeTransport
  epoch: string
  state: BridgeState
  sessions: { live: number; stale: number; foreign: number }
  tools: BridgeToolView[]
  limits: { timeoutMs: number; maxResultBytes: number; logDays: number; idleExitMinutes: number }
  lastCall: BridgeCallView | null
  dataDir: string
  checks: ProbeChecks | null
}

/** 模型视角：`mcp` 与 `tools/list` 的 result 逐字相同。 */
export interface BridgeToolsPayload {
  mcp: { tools: McpToolDefinition[] }
  catalog: BridgeToolView[]
}

export interface BridgeSnippetView {
  json: string
  ps1: string
  args: string[]
  node: string
  entry: string
  dataDir: string
}
