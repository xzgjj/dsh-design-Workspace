/**
 * 桥接试调用区渲染单测（P32-S4）。
 *
 * `callSection` 拆成 toolPicker / argForm / callActions / resultPanel 后，
 * 用假 `el` 断言元素树：默认态、参数字段类型、写风险提示、结果三行。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { callSection } from '../../lib/bridge-sections.js'

const el = (type, props, ...children) => ({ type, props: props ?? {}, children })
const t = (key, vars) => (vars === undefined ? key : `${key}:${JSON.stringify(vars)}`)
const actions = {
  onToggleEnabled() {},
  onProbe() {},
  onCopy() {},
  onRun() {},
  onPickTool() {},
  onField() {},
  onPreset() {},
  onToggleWrite() {},
  onToggleTool() {},
  onStop() {},
  onClear() {},
}

function contextOf(extra = {}) {
  return {
    el,
    t,
    view: null,
    sessions: [],
    calls: [],
    snippet: null,
    probe: null,
    tool: '',
    values: {},
    result: null,
    running: false,
    elapsed: 0,
    busy: '',
    enabled: true,
    state: 'off',
    steps: [],
    effective: 0,
    toolDef: undefined,
    ...extra,
  }
}

function walk(node, visit) {
  if (node === null || node === undefined || typeof node !== 'object') return
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

function findAll(tree, type) {
  const found = []
  walk(tree, node => {
    if (node.type === type) found.push(node)
  })
  return found
}

test('未选工具：没有参数表单，运行按钮按 enabled 控制', () => {
  const tree = callSection(contextOf(), actions)
  assert.equal(findAll(tree, 'section').length, 1)
  assert.equal(findAll(tree, 'form').length + findAll(tree, 'div').filter(node => node.props.className === 'dsd-bridge-form').length, 0)
  const [button] = findAll(tree, 'button')
  assert.equal(button.props.disabled, false)
})

test('参数按 schema 出控件：boolean 下拉、array 输入带提示', () => {
  const toolDef = {
    risk: 'read',
    inputSchema: { properties: { limit: { type: 'array', description: '条数' }, dryRun: { type: 'boolean', description: '只读' } } },
  }
  const tree = callSection(contextOf({ toolDef }), actions)
  const selects = findAll(tree, 'select')
  assert.equal(selects.length, 2) // 工具下拉 + boolean 参数
  const boolean = selects[1]
  assert.equal(boolean.props.value, 'false')
  assert.deepEqual(boolean.children.map(node => node.props.value), ['false', 'true'])
  const input = findAll(tree, 'input')[0]
  assert.equal(input.props.value, '')
  assert.equal(input.props.placeholder, 'set2.bridge.call.arrayHint')
  assert.equal(findAll(tree, 'label').length, 2)
})

test('写风险工具出现提示条', () => {
  const toolDef = { risk: 'write', inputSchema: { properties: {} } }
  const tree = callSection(contextOf({ toolDef }), actions)
  const warns = findAll(tree, 'p').filter(node => String(node.props.className).includes('dsd-bridge-warn'))
  assert.equal(warns.length, 1)
  assert.equal(warns[0].children[0], 'set2.bridge.call.writeWarn')
})

test('结果区：成功/失败 tone、code 与 hint 按存在与否出现', () => {
  const okTree = callSection(contextOf({ result: { ok: true, durationMs: 12, code: null, hint: null, text: '{"a":1}' } }), actions)
  const box = findAll(okTree, 'div').find(node => node.props.className === 'dsd-bridge-result')
  assert.equal(box.props['data-tone'], 'ok')
  assert.equal(findAll(okTree, 'pre').some(node => node.children[0] === '{"a":1}'), true)

  const badTree = callSection(contextOf({ result: { ok: false, durationMs: 3, code: 'BRIDGE_TIMEOUT', hint: '调大超时', text: 'x' } }), actions)
  const bad = findAll(badTree, 'div').find(node => node.props.className === 'dsd-bridge-result')
  assert.equal(bad.props['data-tone'], 'bad')
  assert.equal(findAll(badTree, 'span').some(node => node.children[0] === 'BRIDGE_TIMEOUT'), true)
  assert.equal(findAll(badTree, 'p').some(node => node.children[0] === '调大超时'), true)
})
