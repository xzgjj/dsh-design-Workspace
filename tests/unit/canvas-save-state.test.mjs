/**
 * 画布保存状态机单测（P31-C4）。
 *
 * 锁四件事：读回执区分"有文件/未绑定"、写成功记 revision、
 * 失败按消息归因（revision conflict → conflict）、坏回执不让状态卡在 saving。
 * 推送条数与 pending 由注入的 io 决定，这里一并核对，避免父页收到重复状态。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createSaveState } from '../../lib/canvas-save-state.js'

function harness(options = {}) {
  const posts = []
  let pending = options.pending ?? false
  let clock = 100
  const store = createSaveState({
    post: message => posts.push(message),
    now: () => clock++,
    pending: () => pending,
  })
  return {
    store,
    posts,
    setPending: value => { pending = value },
  }
}

test('读回执：有文件进 idle 并记 revision，没文件进 unbound', () => {
  const box = harness()
  box.store.applyPayload({ action: 'read' }, { absolute: 'D:\\a.drawai', exists: true, revision: 'r1' })
  assert.equal(box.store.current().kind, 'idle')
  assert.equal(box.store.path(), 'D:\\a.drawai')
  assert.equal(box.store.current().revision, 'r1')

  box.store.applyPayload({ action: 'read' }, { absolute: 'D:\\b.drawai', exists: false })
  assert.equal(box.store.current().kind, 'unbound')
  assert.equal(box.store.current().revision, '')
  assert.equal(box.store.failures(), 0)
})

test('写成功：记 saved 与最新 revision，路径缺省沿用上一次', () => {
  const box = harness()
  box.store.applyPayload({ action: 'save' }, { absolute: 'D:\\a.drawai', revision: 'r1', ok: true })
  box.store.applyPayload({ action: 'save' }, { revision: 'r2', ok: true })
  assert.equal(box.store.current().kind, 'saved')
  assert.equal(box.store.current().revision, 'r2')
  assert.equal(box.store.path(), 'D:\\a.drawai')
})

test('失败归因：revision conflict 单独成 conflict，其余算 failed 并累计次数', () => {
  const box = harness()
  box.store.applyPayload({ action: 'save' }, { ok: false, error: 'revision conflict' })
  assert.equal(box.store.current().kind, 'conflict')
  assert.equal(box.store.lastError(), 'revision conflict')

  box.store.applyPayload({ action: 'save' }, { ok: false, error: '磁盘满' })
  assert.equal(box.store.current().kind, 'failed')
  assert.equal(box.store.failures(), 2)
})

test('坏回执与请求异常：都记 failed，不静默放行', () => {
  const box = harness()
  box.store.applyPayload({ action: 'save' }, null)
  assert.equal(box.store.current().kind, 'failed')
  box.store.fail('network down')
  assert.equal(box.store.current().kind, 'failed')
  assert.equal(box.store.lastError(), 'network down')
  assert.equal(box.store.failures(), 2)
})

test('每次状态变化都推送一次，快照的 pending 跟随 io', () => {
  const box = harness({ pending: true })
  box.store.applyPayload({ action: 'read' }, { absolute: 'D:\\a.drawai', exists: true, revision: 'r1' })
  assert.equal(box.posts.length, 1)
  const snapshot = box.store.snapshot()
  assert.equal(snapshot.pending, true)
  assert.equal(snapshot.path, 'D:\\a.drawai')
  assert.equal(box.store.current().pending, true, '推送前把 pending 写进状态')
})
