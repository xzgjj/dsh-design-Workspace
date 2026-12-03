/**
 * 过程链投影单测（`src/client/conversation/activity.ts`）。
 *
 * 锁住四类行为：上下文整批替换、思考按 id 增量合并、工具 call→result 回填、
 * 回合收口不留 running 行。另锁标签/摘要的降级：未知工具用原名，坏 JSON 退回原文。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ACTIVITY_LIMIT,
  THINKING_LIMIT,
  activityFromTurn,
  applyActivity,
  countKinds,
  hasRunning,
  oneLine,
  settleActivity,
  thinkingHead,
  thinkingTail,
  toolLabel,
  toolSummary,
  turnActivity,
} from '../../lib/conversation-activity.js'

test('未知工具不假装修饰，ppt_* 折成幻灯片动作', () => {
  assert.equal(toolLabel('ppt_render'), '渲染文档')
  assert.equal(toolLabel('ppt_check'), '检查版式')
  assert.equal(toolLabel('ppt_create'), '生成幻灯片')
  assert.equal(toolLabel('mystery_tool'), 'mystery_tool')
})

test('工具参数按 description→command→path 的优先级压成单行', () => {
  assert.equal(toolSummary('{"description":"整理大纲","path":"a.md"}'), '整理大纲')
  assert.equal(toolSummary('{"command":"npm test","path":"a.md"}'), 'npm test')
  assert.equal(toolSummary('{"path":"a.md"}'), 'a.md')
  assert.equal(toolSummary('not json\n{'), 'not json {')
  assert.equal(toolSummary('{}'), '')
})

test('oneLine 折叠空白并截断', () => {
  assert.equal(oneLine('  a\n\n b  ', 10), 'a b')
  assert.equal(oneLine('abcdef', 3), 'abc…')
})

test('上下文事件整批替换，不叠成两组注入行', () => {
  const first = applyActivity([], {
    type: 'context', turn: 1, at: 1, items: [{ id: 'skill', label: '技能', detail: 'dsh-ppt' }],
  })
  assert.equal(first.length, 1)
  assert.equal(first[0].text, '技能 · dsh-ppt')

  const second = applyActivity(first, {
    type: 'context', turn: 1, at: 2, items: [
      { id: 'goal', label: '目标', detail: null },
      { id: 'plan', label: '计划', detail: '3 步' },
    ],
  })
  assert.equal(second.length, 2)
  assert.deepEqual(second.map(item => item.kind), ['context', 'context'])
})

test('思考按 turn-step-index 合并，同一 id 追加而非新增行', () => {
  const at = { type: 'thinking', turn: 1, step: 1, index: 0, at: 1, text: '先看' }
  let rows = applyActivity([], at)
  rows = applyActivity(rows, { ...at, at: 2, text: '结构' })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].text, '先看结构')
  assert.equal(rows[0].state, 'running')

  rows = applyActivity(rows, { ...at, index: 1, at: 3, text: '另起一段' })
  assert.equal(rows.length, 2)
})

test('思考超长截断，尾部/首部摘要各自按上限', () => {
  const long = 'a'.repeat(THINKING_LIMIT + 10)
  const rows = applyActivity([], { type: 'thinking', turn: 1, step: 1, index: 0, at: 1, text: long })
  assert.equal(rows[0].text.length, THINKING_LIMIT + 1)
  assert.equal(thinkingTail(long, 5), '…aaaaa')
  assert.equal(thinkingHead(long, 5), 'aaaaa…')
})

test('工具 call 建 running 行，result 回填输出并收口', () => {
  const call = {
    type: 'tool', callId: 'c1', name: 'read', phase: 'call', args: '{"path":"a.md"}', at: 1,
  }
  let rows = applyActivity([], call)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].label, '读取文件')
  assert.equal(rows[0].state, 'running')
  assert.equal(rows[0].text, 'a.md')

  rows = applyActivity(rows, { ...call, phase: 'result', result: '文件内容', ok: true, at: 2 })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].state, 'done')
  assert.equal(rows[0].output, '文件内容')
  assert.equal(rows[0].text, 'a.md')
})

test('工具失败时摘要换成错误标题，状态为 failed', () => {
  const rows = applyActivity([], {
    type: 'tool', callId: 'c2', name: 'terminal', phase: 'result', args: '{"command":"npm test"}', result: 'exit 1: 3 failed', ok: false, at: 3,
  })
  assert.equal(rows[0].state, 'failed')
  assert.equal(rows[0].text, 'exit 1: 3 failed')
})

test('回合结束把 running 行全部落为 done', () => {
  const rows = applyActivity([], { type: 'thinking', turn: 1, step: 1, index: 0, at: 1, text: '想' })
  assert.equal(hasRunning(rows), true)
  const settled = settleActivity(rows)
  assert.equal(hasRunning(settled), false)
  assert.equal(settled[0].state, 'done')
})

test('行数上限保留最近 40 行', () => {
  let rows = []
  for (let i = 0; i < ACTIVITY_LIMIT + 5; i += 1) {
    rows = applyActivity(rows, { type: 'thinking', turn: 1, step: i, index: 0, at: i, text: `t${i}` })
  }
  assert.equal(rows.length, ACTIVITY_LIMIT)
  assert.equal(rows[rows.length - 1].text, `t${ACTIVITY_LIMIT + 4}`)
})

test('历史回合没有 activity 时用轨迹兜底重建', () => {
  const turn = {
    id: 't1', role: 'assistant', text: '好', at: 10,
    context: [{ id: 'skill', label: '技能', detail: 'dsh-ppt' }],
    trace: [{ callId: 'c1', name: 'ppt_render', args: '{"title":"Q3"}', result: 'ok', ok: true }],
    activity: [],
  }
  const rows = turnActivity(turn)
  assert.deepEqual(rows.map(row => row.kind), ['context', 'tool'])
  assert.equal(rows[1].label, '渲染文档')
  assert.equal(rows[1].output, 'ok')
  assert.equal(countKinds(rows).tool, 1)

  assert.equal(turnActivity({ ...turn, activity: [{ id: 'x', kind: 'thinking', label: '思考', text: 'x', at: 1, state: 'done' }] }).length, 1)
})

test('activityFromTurn 对失败工具同样换成错误标题', () => {
  const rows = activityFromTurn({
    id: 't2', role: 'assistant', text: '', at: 10, context: [],
    trace: [{ callId: 'c9', name: 'ppt_render', args: '{}', result: '委托失败', ok: false }],
    activity: [],
  })
  assert.equal(rows[0].state, 'failed')
  assert.equal(rows[0].text, '委托失败')
})

test('技能类工具显示「加载技能」，摘要取技能名（P21 回归）', () => {
 assert.equal(toolLabel('skill'), '加载技能')
 assert.equal(toolLabel('tool_skill'), '加载技能')
 assert.equal(toolLabel('load_skill'), '加载技能')
 assert.equal(toolSummary('{"skill":"web-design"}'), 'web-design')
 assert.equal(toolSummary('{"name":"guizang-page-skill"}'), 'guizang-page-skill')
})
