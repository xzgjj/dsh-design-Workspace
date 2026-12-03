/**
 * 对话壳的纯逻辑单测：SSE 切帧 + 视图归一。
 *
 * 壳本身是 React FC，不在单测里渲染；这里锁住两块"我们自己写的逻辑"：
 * 1. 一帧一帧读、半包退回（`sse.ts`）；
 * 2. 宿主字段缺失/改名时降级而不是抛错（`shared/chat-view.ts`）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { appendTurn, decodeBlock, feedSse } from '../../lib/conversation-sse.js'
import { normalizeDialogue, normalizeTurn, normalizeStats } from '../../lib/conversation-view-contract.js'

test('delta 帧解出文本，多行 data 会拼成一段', () => {
  assert.deepEqual(decodeBlock('event: delta\ndata: {"text":"你"}'), { kind: 'delta', text: '你' })
})

test('run 帧解出运行事件，未知类型返回 null 而不是抛错', () => {
  const tool = decodeBlock('event: run\ndata: {"type":"tool","callId":"c1","name":"read","phase":"call","arguments":"{}","at":1}')
  assert.equal(tool.kind, 'run')
  assert.equal(tool.event.type, 'tool')
  assert.equal(decodeBlock('event: run\ndata: {"type":"nope"}'), null)
})

test('done 帧带回合时归一成 TurnView', () => {
  const frame = decodeBlock(
    'event: done\ndata: {"reply":"好","stats":{"turns":1,"steps":2},"turns":[{"id":"t1","role":"assistant","text":"好","at":10}]}',
  )
  assert.equal(frame.kind, 'done')
  assert.equal(frame.reply, '好')
  assert.equal(frame.turn.id, 't1')
  assert.equal(frame.stats.steps, 2)
})

test('error 帧缺码时回落 INTERNAL', () => {
  assert.deepEqual(decodeBlock('event: error\ndata: {"message":"断了"}'), { kind: 'error', code: 'INTERNAL', message: '断了' })
})

test('半包退回：第二次读才凑齐一帧', () => {
  const first = feedSse('event: delta\ndata: {"text":"你')
  assert.equal(first.frames.length, 0)
  assert.equal(first.rest, 'event: delta\ndata: {"text":"你')
  const second = feedSse(`${first.rest}好"}\n\n`)
  assert.deepEqual(second.frames, [{ kind: 'delta', text: '你好' }])
  assert.equal(second.rest, '')
})

test('一次读到两帧，CRLF 也能切', () => {
  const chunk = 'event: delta\r\ndata: {"text":"a"}\r\n\r\nevent: delta\r\ndata: {"text":"b"}\r\n\r\n'
  assert.deepEqual(feedSse(chunk).frames, [
    { kind: 'delta', text: 'a' },
    { kind: 'delta', text: 'b' },
  ])
})

test('回合缺字段时给默认值，不抛错', () => {
  const turn = normalizeTurn({ role: 'weird' })
  assert.equal(turn.role, 'assistant')
  assert.equal(turn.text, '')
  assert.deepEqual(turn.trace, [])
  assert.equal(turn.stats, null)
})

test('上游 REA 段名在视图里显示为 design-workbench', () => {
  const turn = normalizeTurn({
    id: 't2',
    role: 'assistant',
    context: [{ id: 'system', label: '系统提示', detail: 'rea-workbench' }],
    activity: [{ id: 'context-system', kind: 'context', label: '上下文注入', text: '系统提示 · rea-workbench' }],
  })
  assert.equal(turn.context[0].detail, 'design-workbench')
  assert.equal(turn.activity[0].text, '系统提示 · design-workbench')
})

test('统计缺百分比时保留 null，其余按 0', () => {
  assert.deepEqual(normalizeStats({ turns: 2 }), {
    turns: 2,
    steps: 0,
    toolCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    contextPercent: null,
    durationMs: 0,
    tokensPerSecond: 0,
  })
})

test('历史接口不是对象时给空会话，界面显示空态', () => {
  assert.deepEqual(normalizeDialogue(null), { conversationId: '', title: '新对话', turns: [] })
})

test('同一回合重复下发时按 id 去重', () => {
  const turn = { id: 't1' }
  assert.deepEqual(appendTurn([turn], turn), [turn])
  assert.deepEqual(appendTurn([], turn), [turn])
})
