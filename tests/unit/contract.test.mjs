/**
 * 契约冻结测试：错误码全集、状态映射与信封翻译逐条对齐。
 *
 * 一条错误码漏映射就是一次 500 伪装成功；这里用集合比对而不是抽样。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  API_PREFIX,
  CONTRACT_VERSION,
  DesDesignError,
  ERROR_CODES,
  ERROR_STATUS,
  OP_TYPES,
  statusFor,
  toEnvelope,
} from '../../lib/host/index.js'

test('错误码全集唯一、完整且与 HTTP 映射逐条对齐', () => {
  assert.equal(CONTRACT_VERSION, 1)
  assert.equal(API_PREFIX, '/des-design/api')
  assert.equal(new Set(ERROR_CODES).size, ERROR_CODES.length)
  assert.equal(ERROR_CODES.length, 26)
  assert.deepEqual(Object.keys(ERROR_STATUS).sort(), [...ERROR_CODES].sort())
  for (const code of ERROR_CODES) {
    const status = ERROR_STATUS[code]
    assert.ok(Number.isInteger(status) && status >= 400 && status <= 599, `${code} 的映射不是 4xx/5xx`)
    assert.equal(statusFor(code), status)
  }
  assert.equal(statusFor('REVISION_CONFLICT'), 409)
  assert.equal(statusFor('OP_UNSUPPORTED'), 422)
  assert.equal(statusFor('DISK_FULL'), 507)
  assert.equal(statusFor('PROJECT_NOT_FOUND'), 404)
})

test('Op 白名单与契约类型列表一致（14 条）', () => {
  assert.equal(OP_TYPES.length, 14)
  assert.equal(new Set(OP_TYPES).size, 14)
})

test('已知错误保留码与消息，未知异常落 INTERNAL 500', () => {
  const known = toEnvelope(new DesDesignError('ASSET_MISSING', '资产不存在', { details: { sha: 'x' } }))
  assert.equal(known.ok, false)
  assert.equal(known.error.code, 'ASSET_MISSING')
  assert.equal(known.error.message, '资产不存在')
  assert.deepEqual(known.error.details, { sha: 'x' })

  const unknown = toEnvelope(new TypeError('boom'))
  assert.equal(unknown.ok, false)
  assert.equal(unknown.error.code, 'INTERNAL')
  assert.match(unknown.error.message, /boom/)
})
