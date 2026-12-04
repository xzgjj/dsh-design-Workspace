/**
 * JSON 请求体入口单测（P32-S2）。
 *
 * 两条边界：坏 JSON 只能是 400；超过 4 MB 必须 413，且要在读流阶段就停下，
 * 不能先把整个 body 读进内存再判断。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { MAX_BODY_BYTES, readJsonBody, readJsonBodyOr } from '../../lib/host/index.js'

const URL_ = 'http://127.0.0.1/des-design/api/probe'

function jsonRequest(body, init = {}) {
  return new Request(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body, ...init })
}

test('合法 JSON 原样解析', async () => {
  assert.deepEqual(await readJsonBody(jsonRequest('{"title":"季度复盘"}')), { title: '季度复盘' })
})

test('坏 JSON → BAD_REQUEST', async () => {
  await assert.rejects(readJsonBody(jsonRequest('{ oops')), error => error.code === 'BAD_REQUEST')
})

test('声明体积超限 → PAYLOAD_TOO_LARGE', async () => {
  const request = jsonRequest('{}', { headers: { 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES + 1) } })
  await assert.rejects(readJsonBody(request), error => error.code === 'PAYLOAD_TOO_LARGE')
})

test('流式 body 超限（无 content-length）→ 读流阶段即拒绝', async () => {
  const chunk = new Uint8Array(1024 * 1024).fill(32)
  let pulled = 0
  const stream = new ReadableStream({
    pull(controller) {
      if (pulled >= 8) {
        controller.close()
        return
      }
      pulled += 1
      controller.enqueue(chunk)
    },
  })
  const request = new Request(URL_, { method: 'POST', body: stream, duplex: 'half' })

  await assert.rejects(readJsonBody(request), error => error.code === 'PAYLOAD_TOO_LARGE')
  assert.ok(pulled < 8, `应在超限后立刻取消，实际读了 ${pulled} MB`)
})

test('容错版只吞坏 JSON；超限仍然抛错', async () => {
  assert.deepEqual(await readJsonBodyOr(jsonRequest('not json'), {}), {})
  const tooBig = jsonRequest('{}', { headers: { 'content-type': 'application/json', 'content-length': String(MAX_BODY_BYTES + 1) } })
  await assert.rejects(readJsonBodyOr(tooBig, {}), error => error.code === 'PAYLOAD_TOO_LARGE')
})
