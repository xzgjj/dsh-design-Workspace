/**
 * 信任栅栏单测：纯函数，不碰网络。
 * 覆盖 loopback 判定、同源 Origin、cross-site、Origin: null、畸形 Origin。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { isLoopbackHostname, isTrustedApiRequest } from '../../lib/host/index.js'

test('loopback hostname: localhost / 127.x / ::1 为真，其余为假', () => {
  assert.equal(isLoopbackHostname('localhost'), true)
  assert.equal(isLoopbackHostname('127.0.0.1'), true)
  assert.equal(isLoopbackHostname('127.12.0.9'), true)
  assert.equal(isLoopbackHostname('[::1]'), true)
  assert.equal(isLoopbackHostname('127.0.0.256'), false)
  assert.equal(isLoopbackHostname('example.com'), false)
})

test('缺失 Host 直接拒绝', () => {
  assert.equal(isTrustedApiRequest({ headers: {} }), false)
})

test('非 loopback Host 拒绝（DNS rebinding）', () => {
  assert.equal(isTrustedApiRequest({ headers: { host: 'evil.example:8080' } }), false)
})

test('同源 Origin 放行', () => {
  assert.equal(
    isTrustedApiRequest({ headers: { host: '127.0.0.1:5123', origin: 'http://127.0.0.1:5123' } }),
    true,
  )
})

test('跨源 Origin 拒绝', () => {
  assert.equal(
    isTrustedApiRequest({ headers: { host: '127.0.0.1:5123', origin: 'http://evil.example' } }),
    false,
  )
})

test('Origin: null 拒绝（sandbox iframe / file:）', () => {
  assert.equal(isTrustedApiRequest({ headers: { host: 'localhost:1', origin: 'null' } }), false)
})

test('sec-fetch-site: cross-site 拒绝', () => {
  assert.equal(
    isTrustedApiRequest({ headers: { host: 'localhost:1', 'sec-fetch-site': 'cross-site' } }),
    false,
  )
})

test('畸形 Origin 拒绝，带凭据的 Origin 拒绝', () => {
  assert.equal(isTrustedApiRequest({ headers: { host: 'localhost:1', origin: 'not a url' } }), false)
  assert.equal(
    isTrustedApiRequest({ headers: { host: 'localhost:1', origin: 'http://user:pw@localhost:1' } }),
    false,
  )
})
