/**
 * 策略层单测（P22）：五道闸的顺序与错误码必须逐条覆盖。
 *
 * disabled 排最前，是为了让"关掉"这件事永远优先于参数错误；
 * 顺序错了，模型会以为改参数就能过。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { normalizeSettings } from '../../lib/host/index.js'
import { decidePolicy } from '../../lib/bridge-policy.js'

function settingsOf(bridge) {
  return normalizeSettings({ bridge })
}

const OPEN = settingsOf({ enabled: true })

test('总开关关闭时任何能力都先回 BRIDGE_DISABLED', () => {
  const result = decidePolicy({ settings: settingsOf({ enabled: false }), id: 'des_design_info', args: {} })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'BRIDGE_DISABLED')
  assert.equal(typeof result.error.hint, 'string')
})

test('未知或形状不合法的 id 回 OP_UNSUPPORTED', () => {
  for (const id of ['des_design_nope', 'mcp__des_design_info']) {
    const result = decidePolicy({ settings: OPEN, id, args: {} })
    assert.equal(result.ok, false)
    assert.equal(result.error.code, 'OP_UNSUPPORTED')
  }
})

test('单项白名单关闭时回 BRIDGE_DENIED', () => {
  const settings = settingsOf({ enabled: true, allow: { des_design_info: false } })
  const result = decidePolicy({ settings, id: 'des_design_info', args: {} })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'BRIDGE_DENIED')
})

test('写类能力：单项、总闸、confirm 三步依次拦截', () => {
  const args = { title: '样张', kind: 'page' }
  const noAllow = decidePolicy({ settings: OPEN, id: 'des_design_project_create', args: { ...args, confirm: true } })
  assert.equal(noAllow.error.code, 'BRIDGE_DENIED')
  assert.match(noAllow.error.message, /未被允许/)

  const allowNoGate = settingsOf({ enabled: true, allow: { des_design_project_create: true } })
  const noGate = decidePolicy({ settings: allowNoGate, id: 'des_design_project_create', args: { ...args, confirm: true } })
  assert.equal(noGate.error.code, 'BRIDGE_DENIED')
  assert.match(noGate.error.message, /总闸/)

  const noConfirm = decidePolicy({ settings: settingsOf({ enabled: true, allowWrite: true, allow: { des_design_project_create: true } }), id: 'des_design_project_create', args })
  assert.equal(noConfirm.error.code, 'BRIDGE_DENIED')
  assert.match(noConfirm.error.message, /confirm/)
})

const OPEN_WRITE = settingsOf({ enabled: true, allowWrite: true, allow: { des_design_project_create: true } })

test('confirm 只写在参数里也算数；HTTP 独立位会折进参数再校验', () => {
  const inArgs = decidePolicy({ settings: OPEN_WRITE, id: 'des_design_project_create', args: { title: '样张', kind: 'page', confirm: true } })
  assert.equal(inArgs.ok, true)
  assert.equal(inArgs.tool.risk, 'write')

  const viaFlag = decidePolicy({ settings: OPEN_WRITE, id: 'des_design_project_create', args: { title: '样张', kind: 'page' }, confirm: true })
  assert.equal(viaFlag.ok, true)
  assert.equal(viaFlag.args.confirm, true)
})

test('参数不合 schema 回 BAD_REQUEST 并带路径', () => {
  const result = decidePolicy({ settings: OPEN, id: 'des_design_echo', args: { message: 'hi', extra: 1 } })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'BAD_REQUEST')
  assert.equal(result.error.details.path, 'extra')
})

test('只读能力补好默认值，拒绝多余键后返回净化参数', () => {
  const result = decidePolicy({ settings: OPEN, id: 'des_design_projects_list', args: {} })
  assert.equal(result.ok, true)
  assert.equal(result.args.limit, 20)
})
