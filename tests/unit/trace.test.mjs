/**
 * 追踪内核单测（P13-2）：脱敏、落盘、读取过滤、修剪与聚合。
 *
 * 这些都是纯逻辑，不启动 HTTP，也不调用模型。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { redactAttrs, summarizeText, TRACE_TEXT_LIMIT } from '../../lib/trace-shared.js'
import { TraceStore, aggregate, percentile, dayOf } from '../../lib/trace-store.js'
import { TraceRecorder } from '../../lib/trace-recorder.js'

async function withDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-trace-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('脱敏：密钥类键整条丢弃，正文类折成单行摘要', () => {
  const attrs = redactAttrs({
    apiKey: 'sk-123456',
    Authorization: 'Bearer x',
    prompt: '第一行\n第二行  多余空白',
    model: 'deepseek-flash',
    nested: { a: 1 },
  })
  assert.equal(attrs.apiKey, undefined)
  assert.equal(attrs.Authorization, undefined)
  assert.equal(attrs.prompt, '第一行 第二行 多余空白')
  assert.equal(attrs.model, 'deepseek-flash')
  assert.equal(attrs.nested, 'object')
})

test('摘要超长截断，并保留省略号', () => {
  const text = 'a'.repeat(TRACE_TEXT_LIMIT + 20)
  const summary = summarizeText(text)
  assert.equal(summary.length, TRACE_TEXT_LIMIT + 1)
  assert.ok(summary.endsWith('…'))
})

test('落盘与读取：按 since / kind / limit 过滤，坏行不阻断', async () => {
  await withDir(async dir => {
    const store = new TraceStore(join(dir, 'trace'))
    const base = { span: 's1', at: 1000, kind: 'model', name: 'rea.chat', status: 'ok', durationMs: 12, attrs: { model: 'm' } }
    await store.append({ id: 'a', ...base })
    await store.append({ id: 'b', ...base, at: 2000, kind: 'artifact', name: 'ppt.export', durationMs: 3 })
    // 手写一行坏 JSON：模拟落盘被截断。
    const { appendFile } = await import('node:fs/promises')
    await appendFile(join(dir, 'trace', `${dayOf(1000)}.jsonl`), '{bad\n', 'utf8')

    const all = await store.read({ limit: 10 })
    assert.equal(all.total, 2)
    assert.deepEqual(all.events.map(event => event.id), ['a', 'b'])

    const artifacts = await store.read({ kind: 'artifact' })
    assert.deepEqual(artifacts.events.map(event => event.id), ['b'])

    const recent = await store.read({ since: 1500 })
    assert.deepEqual(recent.events.map(event => event.id), ['b'])
    assert.deepEqual((await store.read({ limit: 1 })).events.map(event => event.id), ['b'])
  })
})

test('修剪：超过保留天数先删旧文件，超过容量再删最旧', async () => {
  await withDir(async dir => {
    const store = new TraceStore(join(dir, 'trace'))
    const now = Date.parse('2026-12-03T12:00:00.000Z')
    await store.append({ id: 'old', span: 's', at: now - 10 * 86400000, kind: 'model', name: 'x', status: 'ok' })
    await store.append({ id: 'fresh', span: 's', at: now, kind: 'model', name: 'x', status: 'ok' })
    const byAge = await store.prune({ days: 7, now })
    assert.equal(byAge.removed, 1)
    assert.ok((await store.read()).events.every(event => event.id === 'fresh'))
    const bySize = await store.prune({ days: 365, maxBytes: 1, now })
    assert.equal(bySize.removed, 1)
    assert.equal((await store.read()).total, 0)
  })
})

test('聚合：次数、失败数与 P50/P95', () => {
  const events = [10, 20, 30, 40].map((durationMs, index) => ({
    id: `e${index}`, span: 's', at: index, kind: 'model', name: 'rea.chat', status: index === 3 ? 'error' : 'ok', durationMs,
  }))
  const rows = aggregate(events)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].count, 4)
  assert.equal(rows[0].errorCount, 1)
  assert.equal(rows[0].p50Ms, 20)
  assert.equal(rows[0].p95Ms, 40)
  assert.equal(percentile([], 0.5), null)
})

test('记录器：span 收尾只发生一次，关闭后不写盘', async () => {
  await withDir(async dir => {
    const store = new TraceStore(join(dir, 'trace'))
    const recorder = new TraceRecorder(store)
    const span = recorder.span({ kind: 'model', name: 'rea.chat', attrs: { model: 'm' } })
    span.end({ status: 'ok', durationMs: 5 })
    span.end({ status: 'error', durationMs: 9 })
    await new Promise(resolve => setTimeout(resolve, 50))
    const { events } = await store.read()
    assert.deepEqual(events.map(event => event.status), ['start', 'ok'])

    const silent = new TraceRecorder(store, { enabled: false })
    silent.artifact('ppt.export', 'C:/tmp/a.html', 12)
    await new Promise(resolve => setTimeout(resolve, 50))
    assert.equal((await store.read()).total, 2)
  })
})
