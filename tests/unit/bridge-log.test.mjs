/**
 * 调用日志单测（P22）：脱敏、追加、倒序读取、清空。
 *
 * 日志是"模型看到了什么"的唯一留档，脱敏漏一个键就等于把密钥写进磁盘。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { appendFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BridgeLog, redact } from '../../lib/bridge-log.js'

test('redact：密钥类键打码、长字符串截断、数组与深度有上限', () => {
  const redacted = redact({
    apiKey: 'sk-live-123',
    nested: { token: 'abc', note: 'keep' },
    long: 'x'.repeat(400),
    many: Array.from({ length: 40 }, (_, index) => index),
  })
  assert.equal(redacted.apiKey, '***')
  assert.equal(redacted.nested.token, '***')
  assert.equal(redacted.nested.note, 'keep')
  assert.equal(redacted.long.length <= 210, true)
  assert.equal(redacted.many.length, 20)
})

test('append → read 升序取尾部；clear 之后为空', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-bridge-log-'))
  try {
    const log = new BridgeLog(join(dir, 'calls'))
    await log.append({ at: 1, tool: 'a' })
    await log.append({ at: 2, tool: 'b' })
    await log.append({ at: 3, tool: 'c' })
    const page = await log.read(2)
    assert.deepEqual(page.items.map(item => item.tool), ['b', 'c'])
    assert.equal(page.total, 3)

    await log.clear()
    const empty = await log.read(5)
    assert.deepEqual(empty.items, [])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('坏行不影响读取：跳过而不是整份失败', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-bridge-log-'))
  try {
    const log = new BridgeLog(join(dir, 'calls'))
    await log.append({ at: 1, tool: 'ok' })
    await appendFile(log.fileFor(1), '{ not json\n', 'utf8')
    const page = await log.read(5)
    assert.deepEqual(page.items.map(item => item.tool), ['ok'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
