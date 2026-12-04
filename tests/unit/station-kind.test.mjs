/**
 * 工位描述符表单测（P32-S3）。
 *
 * 表是四类工程的唯一元数据来源：新增工位必须同时补描述符，
 * 这里的完整性断言会在漏补时立刻红。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { STATIONS, emptyPayload, isStationKind, stationOf, validateStationPayload } from '../../lib/host/index.js'

test('描述符覆盖四类工位且不重复', () => {
  const kinds = STATIONS.map(row => row.kind)
  assert.deepEqual([...kinds].sort(), ['card', 'page', 'ppt', 'text'])
  assert.equal(new Set(kinds).size, kinds.length)
})

test('描述符自洽：ppt 无载荷无产物；其余三工位都有载荷与主产物', () => {
  for (const row of STATIONS) {
    if (row.kind === 'ppt') {
      assert.equal(row.payload, null)
      assert.equal(row.artifact, null)
      continue
    }
    assert.equal(row.payload, row.kind)
    assert.equal(typeof row.artifact, 'string')
    assert.equal(emptyPayload(row.payload, '标题').kind, row.kind)
  }
})

test('isStationKind 只认四类；stationOf 对未知 kind 属于编程错误', () => {
  assert.equal(isStationKind('card'), true)
  assert.equal(isStationKind('deck'), false)
  assert.equal(isStationKind(''), false)
  assert.equal(isStationKind(undefined), false)
  assert.equal(stationOf('page').labelKey, 'kind.page')
  assert.throws(() => stationOf('deck'), /未知工位/)
})

test('载荷 kind 非法与工程类型不一致都是 BAD_REQUEST', () => {
  const unknown = validateStationPayload('page', { kind: 'deck' })
  assert.equal(unknown.ok, false)
  assert.match(unknown.issue.message, /page\/card\/text/)

  const mismatch = validateStationPayload('card', emptyPayload('page', '标题'))
  assert.equal(mismatch.ok, false)
  assert.match(mismatch.issue.message, /不一致/)
})
