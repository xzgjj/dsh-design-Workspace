/**
 * 对话线程仓储：新建、追加、刷新恢复、非法 id 与缺失线程的降级。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOST = new URL('../../lib/host/index.js', import.meta.url)

function turn(threadId, prompt, reply) {
  return {
    id: `turn-${Math.random().toString(16).slice(2, 10)}`,
    threadId,
    prompt,
    reply,
    activity: [{ id: 'a1', kind: 'context', label: '读取上下文', status: 'done', at: 1 }],
    stats: { steps: 1, durationMs: 12, tokensIn: null, tokensOut: null, tokensPerSec: null, cacheHitPercent: null, contextPercent: null },
    plan: null,
    canceled: false,
    createdAt: Date.now(),
  }
}

test('新建线程写入 thread.json，标题取首条消息前 30 字', async () => {
  const { ensureThread } = await import(HOST.href)
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-thread-'))
  try {
    const thread = await ensureThread(dataDir, undefined, '帮我做一份季度复盘演示文稿，覆盖收入、成本和下季度计划')
    assert.equal(thread.created, true)
    assert.match(thread.id, /^thr-[0-9a-f]{12}$/)
    assert.equal(thread.title, '帮我做一份季度复盘演示文稿，覆盖收入、成本和下季度计划')
    const file = JSON.parse(await readFile(join(dataDir, 'threads', thread.id, 'thread.json'), 'utf8'))
    assert.equal(file.id, thread.id)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('追加两轮后刷新恢复：用户/助手消息成对出现，顺序正确', async () => {
  const { ensureThread, appendTurn, readHistory } = await import(HOST.href)
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-thread-'))
  try {
    const thread = await ensureThread(dataDir, undefined, '第一句')
    await appendTurn(dataDir, turn(thread.id, '第一句', '第一答'))
    await appendTurn(dataDir, turn(thread.id, '第二句', '第二答'))
    const history = await readHistory(dataDir, thread.id, 20)
    assert.equal(history.threadId, thread.id)
    assert.equal(history.messages.length, 4)
    assert.deepEqual(history.messages.map(item => item.role), ['user', 'assistant', 'user', 'assistant'])
    assert.equal(history.messages[3].text, '第二答')
    assert.equal(history.turns.length, 2)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('非法 threadId 与不存在的线程都按显式错误返回', async () => {
  const { ensureThread, readHistory } = await import(HOST.href)
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-thread-'))
  try {
    await assert.rejects(() => ensureThread(dataDir, '../escape', 'x'), /BAD_REQUEST/)
    await assert.rejects(() => readHistory(dataDir, 'thr-000000000000', 10), /NOT_FOUND/)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('重启后复用已有线程，不重置标题', async () => {
  const { ensureThread } = await import(HOST.href)
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-thread-'))
  try {
    const first = await ensureThread(dataDir, undefined, '原始标题')
    const second = await ensureThread(dataDir, first.id, '另一个标题')
    assert.equal(second.created, false)
    assert.equal(second.title, '原始标题')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})
