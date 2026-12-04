/**
 * 画布保存闭环的共享契约单测（P29）。
 *
 * 这一层是"宿主与画布之间唯一被信任的形状"：来自 iframe 的消息一律不可信，
 * 所以逐条钉住归一化与白名单，避免哪天松口的字段把脏数据带进顶栏。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import {
  emptyCanvasStatus,
  isCanvasSaveKind,
  normalizeCanvasStatus,
  readCanvasMessage,
  canvasBadge,
  blocksSwitch,
  shortRevision,
} from '../../lib/canvas-save.js'

const ORIGIN = 'http://127.0.0.1:5173'

test('没有任何状态时不假装已保存：初值是 unbound 且不 pending', () => {
  const status = emptyCanvasStatus()
  assert.equal(status.kind, 'unbound')
  assert.equal(status.path, '')
  assert.equal(status.revision, '')
  assert.equal(status.pending, false)
})

test('未知 kind 退回 unbound，非字符串字段清空，pending 只认布尔 true', () => {
  const status = normalizeCanvasStatus({
    kind: 'weird', path: 42, revision: null, at: 'now', error: {}, pending: 'yes',
  })
  assert.deepEqual(status, { kind: 'unbound', path: '', revision: '', at: 0, error: '', pending: false })

  const good = normalizeCanvasStatus({ kind: 'saved', path: '/a.drawai', revision: 'abc123', at: 7, error: '', pending: true })
  assert.deepEqual(good, { kind: 'saved', path: '/a.drawai', revision: 'abc123', at: 7, error: '', pending: true })
})

test('kind 白名单不接受空串与大小写变体', () => {
  assert.equal(isCanvasSaveKind('saved'), true)
  assert.equal(isCanvasSaveKind('SAVED'), false)
  assert.equal(isCanvasSaveKind(''), false)
  assert.equal(isCanvasSaveKind(undefined), false)
})

test('跨源消息一律丢弃（同源 iframe 也可能被注入）', () => {
  assert.equal(readCanvasMessage({ type: 'dsd:canvas/ready' }, 'http://evil.example', ORIGIN), null)
  assert.equal(readCanvasMessage({ type: 'dsd:canvas/flush', id: 'x' }, ORIGIN, ORIGIN)?.type, 'dsd:canvas/flush')
})

test('白名单外的 type、缺 id 的 flush 回执都不放行', () => {
  assert.equal(readCanvasMessage({ type: 'dsd:canvas/other' }, ORIGIN, ORIGIN), null)
  assert.equal(readCanvasMessage({ type: 'dsd:canvas/flushed', ok: true }, ORIGIN, ORIGIN), null)
  assert.equal(readCanvasMessage('dsd:canvas/ready', ORIGIN, ORIGIN), null)
})

test('flushed 只把 ok===true 当成功，其它一律算失败', () => {
  const ok = readCanvasMessage({ type: 'dsd:canvas/flushed', id: 'f1', ok: true, revision: 'abc123' }, ORIGIN, ORIGIN)
  assert.deepEqual(ok, { type: 'dsd:canvas/flushed', id: 'f1', ok: true, revision: 'abc123' })

  const bad = readCanvasMessage({ type: 'dsd:canvas/flushed', id: 'f2', ok: 'yes', error: 'x' }, ORIGIN, ORIGIN)
  assert.equal(bad.ok, false)
  assert.equal(bad.error, 'x')
})

test('state 消息里的 status 会被归一化后才交给调用方', () => {
  const message = readCanvasMessage({ type: 'dsd:canvas/state', status: { kind: 'bad', pending: 1 } }, ORIGIN, ORIGIN)
  assert.equal(message.type, 'dsd:canvas/state')
  assert.equal(message.status.kind, 'unbound')
  assert.equal(message.status.pending, false)
})

test('徽标：六种状态各有语气，失败与冲突都是 bad', () => {
  const toneOf = kind => {
    const status = { ...emptyCanvasStatus(), kind }
    return canvasBadge(status)
  }
  assert.deepEqual(toneOf('unbound'), { tone: 'quiet', key: 'canvas.save.unbound' })
  assert.deepEqual(toneOf('idle'), { tone: 'quiet', key: 'canvas.save.idle' })
  assert.deepEqual(toneOf('saving'), { tone: 'busy', key: 'canvas.save.saving' })
  assert.deepEqual(toneOf('saved'), { tone: 'ok', key: 'canvas.save.saved' })
  assert.deepEqual(toneOf('failed'), { tone: 'bad', key: 'canvas.save.failed' })
  assert.deepEqual(toneOf('conflict'), { tone: 'bad', key: 'canvas.save.conflict' })
})

test('只有在"改动还没落盘"时才阻止切走；只是没绑定文件不算', () => {
  const state = extra => ({ ...emptyCanvasStatus(), ...extra })
  assert.equal(blocksSwitch(state({ kind: 'unbound' })), false)
  assert.equal(blocksSwitch(state({ kind: 'saved' })), false)
  assert.equal(blocksSwitch(state({ kind: 'idle' })), false)
  assert.equal(blocksSwitch(state({ kind: 'saved', pending: true })), true)
  assert.equal(blocksSwitch(state({ kind: 'saving' })), true)
  assert.equal(blocksSwitch(state({ kind: 'failed' })), true)
  assert.equal(blocksSwitch(state({ kind: 'conflict' })), true)
})

test('revision 只显示前 7 位，短串原样返回', () => {
  assert.equal(shortRevision('0123456789ab'), '0123456')
  assert.equal(shortRevision('abc'), 'abc')
  assert.equal(shortRevision(''), '')
})
