/**
 * CLI 单测（P13-2）：参数解析与 `trace export` 落盘。
 *
 * CLI 的可测部分是"参数 → 文件"，不拉起整个进程。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { parseTraceArgs, parseSince, runTrace } from '../../lib/cli-trace.js'
import { TraceStore } from '../../lib/trace-store.js'

test('参数解析：子命令、--data-dir、--since、--kind 与默认值', () => {
  const parsed = parseTraceArgs(['stats', '--data-dir', './data', '--days', '3'], 'C:/default')
  assert.equal(parsed.command, 'stats')
  assert.equal(parsed.dataDir, resolve('./data'))
  assert.equal(parsed.days, 3)

  const fallback = parseTraceArgs([], 'C:/default')
  assert.equal(fallback.command, 'tail')
  assert.equal(fallback.dataDir, resolve('C:/default'))

  assert.equal(parseTraceArgs(['tail', '--kind', 'artifact'], 'C:/d').kind, 'artifact')
  assert.equal(parseTraceArgs(['tail', '--kind', 'route'], 'C:/d').kind, undefined)
})

test('--since 同时接受毫秒与 ISO 日期，非法值回落 undefined', () => {
  assert.equal(parseSince('1500'), 1500)
  assert.equal(parseSince('2026-12-03T00:00:00.000Z'), Date.parse('2026-12-03T00:00:00.000Z'))
  assert.equal(parseSince('not-a-date'), undefined)
  assert.equal(parseSince(undefined), undefined)
})

test('export 落一份 JSON，未知子命令返回 2', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-trace-cli-'))
  try {
    const store = new TraceStore(join(dir, 'trace'))
    await store.append({ id: 'e1', span: 's', at: Date.now(), kind: 'model', name: 'rea.chat', status: 'ok', durationMs: 4 })
    const out = join(dir, 'export.json')
    assert.equal(await runTrace(['export', '--data-dir', dir, '--out', out], dir), 0)
    const payload = JSON.parse(await readFile(out, 'utf8'))
    assert.equal(payload.total, 1)

    assert.equal(await runTrace(['nope'], dir), 2)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
