/**
 * 桥契约单测（P22）：描述符、参数校验、工具视图与状态机。
 *
 * 锁的是"模型看到的那张表"：id 合法且唯一、只读默认开写默认关、
 * description 必须带调用时机、schema 拒绝未知键并补默认值。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import {
  BRIDGE_TOOLS,
  BRIDGE_TOOL_ID_PATTERN,
  defaultBridgeAllow,
  deriveBridgeState,
  findBridgeTool,
  isToolEffective,
  toMcpTools,
  validateArgs,
} from '../../lib/bridge-shared.js'

test('能力 id 全部合法、唯一，且数量固定为 7', () => {
  assert.equal(BRIDGE_TOOLS.length, 7)
  assert.equal(new Set(BRIDGE_TOOLS.map(tool => tool.id)).size, 7)
  for (const tool of BRIDGE_TOOLS) assert.match(tool.id, BRIDGE_TOOL_ID_PATTERN)
})

test('默认策略：5 只读开、2 写入关', () => {
  const allow = defaultBridgeAllow()
  const reads = BRIDGE_TOOLS.filter(tool => tool.risk === 'read')
  const writes = BRIDGE_TOOLS.filter(tool => tool.risk === 'write')
  assert.equal(reads.length, 5)
  assert.equal(writes.length, 2)
  for (const tool of reads) assert.equal(allow[tool.id], true, tool.id)
  for (const tool of writes) assert.equal(allow[tool.id], false, tool.id)
})

test('写类要总闸与单项同时开才生效；总开关关掉后全部不生效', () => {
  const allow = { ...defaultBridgeAllow(), des_design_project_create: true }
  assert.equal(isToolEffective('des_design_project_create', 'write', allow, false, true), false)
  assert.equal(isToolEffective('des_design_project_create', 'write', allow, true, true), true)
  assert.equal(isToolEffective('des_design_info', 'read', allow, true, false), false)
})

test('MCP 工具表按 id 排序，description 带调用时机，输入 schema 原样透传', () => {
  const tools = toMcpTools(BRIDGE_TOOLS)
  assert.deepEqual(tools.map(tool => tool.name), [...BRIDGE_TOOLS].map(tool => tool.id).sort())
  const info = tools.find(tool => tool.name === 'des_design_info')
  assert.match(info.description, /调用时机：/)
  assert.equal(info.inputSchema.type, 'object')
  assert.equal(info.annotations.readOnlyHint, true)
})

test('参数校验：未知键拒绝并给路径，缺省值补齐，类型不符拒绝', () => {
  const echo = findBridgeTool('des_design_echo')
  const ok = validateArgs(echo.inputSchema, { message: 'hi' })
  assert.equal(ok.ok, true)
  assert.equal(ok.value.delayMs, 0)

  const unknown = validateArgs(echo.inputSchema, { message: 'hi', nope: 1 })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.issue.path, 'nope')

  const wrong = validateArgs(echo.inputSchema, { message: 42 })
  assert.equal(wrong.ok, false)
  assert.equal(wrong.issue.path, 'message')

  const list = validateArgs(findBridgeTool('des_design_projects_list').inputSchema, { limit: 500 })
  assert.equal(list.ok, false)
})

test('id 形状不合法的工具不进入查表', () => {
  assert.equal(findBridgeTool('mcp__des_design_info'), undefined)
  assert.equal(BRIDGE_TOOL_ID_PATTERN.test('des_design_INFO'), false)
})

test('状态机：关 → 待连 → 在线；自检失败优先报故障，部分策略滞后报降级', () => {
  assert.equal(deriveBridgeState({ enabled: false, probeOk: true, live: 2, lagging: 0 }), 'off')
  assert.equal(deriveBridgeState({ enabled: true, probeOk: false, live: 0, lagging: 0 }), 'broken')
  assert.equal(deriveBridgeState({ enabled: true, probeOk: null, live: 0, lagging: 0 }), 'armed')
  assert.equal(deriveBridgeState({ enabled: true, probeOk: true, live: 1, lagging: 0 }), 'live')
  assert.equal(deriveBridgeState({ enabled: true, probeOk: true, live: 1, lagging: 1 }), 'degraded')
})

test('能力快照与代码一致：描述符改了必须同步 docs/bridge-tools.snapshot.json', async () => {
  const path = fileURLToPath(new URL('../../docs/bridge-tools.snapshot.json', import.meta.url))
  const snapshot = JSON.parse(await readFile(path, 'utf8'))
  assert.deepEqual(snapshot.tools, JSON.parse(JSON.stringify(BRIDGE_TOOLS)))
})
