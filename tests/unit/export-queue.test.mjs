/**
 * 导出队列：并发 1、状态五态、排队取消立即生效。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createExportQueue } from '../../lib/host/index.js'

test('并发 1：第二条排队，全部落地后都是 done', async () => {
  const order = []
  const queue = createExportQueue(async projectId => {
    order.push(`start:${projectId}`)
    await new Promise(done => setTimeout(done, 30))
    order.push(`end:${projectId}`)
    return { ok: true }
  }, 1)
  const first = queue.enqueue('p1')
  const second = queue.enqueue('p2')
  assert.equal(first.state, 'running')
  assert.equal(second.state, 'queued')
  await queue.idle()
  assert.deepEqual(order, ['start:p1', 'end:p1', 'start:p2', 'end:p2'])
  assert.equal(queue.get(first.id).state, 'done')
  assert.equal(queue.get(second.id).state, 'done')
})

test('排队中取消 → canceled，且不再执行', async () => {
  let ran = 0
  const queue = createExportQueue(async () => {
    ran += 1
    await new Promise(done => setTimeout(done, 20))
    return {}
  }, 1)
  queue.enqueue('p1')
  const queued = queue.enqueue('p2')
  assert.equal(queue.cancel(queued.id), true)
  assert.equal(queue.get(queued.id).state, 'canceled')
  await queue.idle()
  assert.equal(ran, 1)
})

test('执行失败 → failed 且带原因；未知任务返回 false', async () => {
  const queue = createExportQueue(async () => {
    throw new Error('引擎炸了')
  }, 1)
  const job = queue.enqueue('p1')
  await queue.idle()
  assert.equal(queue.get(job.id).state, 'failed')
  assert.match(queue.get(job.id).error, /引擎炸了/)
  assert.equal(queue.cancel('job-nope'), false)
  assert.equal(queue.get('job-nope'), null)
})
