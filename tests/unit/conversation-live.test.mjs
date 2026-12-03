/**
 * 流式实时回合单测（`src/client/conversation/live.ts`）。
 *
 * 锁四件事：
 * 1. 没有正文时，`run` 帧也要变成可见的过程行（“网页工位没有流式”的回归）；
 * 2. 阶段与耗时文案随帧变化，运行中永远有一行在动；
 * 3. 出错/停止把已生成正文固化成回合，不能清空；
 * 4. 停止后与空回合不造空壳。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  applyLive,
  IDLE_LIVE,
  liveHint,
  liveTurnOf,
  pendingTurn,
  phaseOf,
  startLive,
  useLiveClock,
} from '../../lib/conversation-live.js'

const t = (key, params) => (params === undefined ? key : `${key}:${JSON.stringify(params)}`)

const thinking = (text, index = 0) => ({ type: 'thinking', turn: 1, step: 1, index, text, at: 10 })
const call = (name = 'terminal') => ({ type: 'tool', callId: 'c1', name, phase: 'call', args: '{"command":"npm test"}', result: null, ok: null, at: 11 })
const result = (name = 'terminal') => ({ type: 'tool', callId: 'c1', name, phase: 'result', args: '{"command":"npm test"}', result: 'ok', ok: true, at: 12 })

test('delta 追加正文并进入回答阶段', () => {
  const live = applyLive(startLive(1000), { kind: 'delta', text: '你好' })
  assert.equal(live.text, '你好')
  assert.equal(live.phase, 'writing')
  assert.equal(phaseOf(live.rows, live.text), 'writing')
})

test('只有 run 帧、没有正文时也有可见过程行（工位不再像卡住）', () => {
  const live = applyLive(startLive(1000), { kind: 'run', event: thinking('先想一下') })
  assert.equal(live.rows.length, 1)
  assert.equal(live.rows[0].label, '思考')
  assert.equal(live.phase, 'thinking')
  assert.equal(live.text, '')
  assert.notEqual(liveHint(live, 1000, t), '')
})

test('工具调用阶段：标签是动作而不是线缆名，提示带动作与秒数', () => {
  const live = applyLive(startLive(1000), { kind: 'run', event: call('terminal') })
  assert.equal(live.rows[0].label, '运行命令')
  assert.equal(live.rows[0].state, 'running')
  assert.equal(live.phase, 'tool')
  const hint = liveHint(live, 4000, t)
  assert.match(hint, /chat\.live\.tool/)
  assert.match(hint, /"seconds":3/)
})

test('工具结果落定后回到思考阶段，行状态变 done', () => {
  const live = applyLive(applyLive(startLive(1), { kind: 'run', event: call() }), { kind: 'run', event: result() })
  assert.equal(live.rows[0].state, 'done')
  assert.equal(live.phase, 'thinking')
})

test('seconds 从回合开始算，早于开始的 now 记为 0', () => {
  const live = startLive(5000)
  assert.match(liveHint(live, 5000, t), /"seconds":0/)
  assert.match(liveHint(live, 5000, t), /chat\.live\.connecting/)
  assert.match(liveHint(live, 1000, t), /"seconds":0/)
  assert.equal(liveHint(IDLE_LIVE, 9000, t), '')
})

test('出错时保留已生成正文与过程行，状态 error', () => {
  let live = applyLive(startLive(1000), { kind: 'run', event: thinking('想') })
  live = applyLive(live, { kind: 'delta', text: '写到一半' })
  const turn = liveTurnOf(live, 'error')
  assert.equal(turn.text, '写到一半')
  assert.equal(turn.state, 'error')
  assert.equal(turn.reason, 'error')
  assert.equal(turn.activity[0].state, 'done')
  assert.match(turn.id, /live-/)
})

test('停止时保留部分正文，状态 interrupted', () => {
  const live = applyLive(startLive(1000), { kind: 'delta', text: '半句' })
  const turn = liveTurnOf(live, 'interrupted')
  assert.equal(turn.text, '半句')
  assert.equal(turn.state, 'interrupted')
  assert.equal(turn.reason, 'aborted')
})

test('空回合固化成 null，不追加空气泡', () => {
  assert.equal(liveTurnOf(startLive(1000), 'error'), null)
  assert.equal(liveTurnOf(IDLE_LIVE, 'interrupted'), null)
})

test('没有结束时，运行中的行不提前落定', () => {
  const live = applyLive(startLive(1), { kind: 'run', event: call() })
  assert.equal(live.rows[0].state, 'running')
})

test('本地回合工厂：角色、时间与空过程链', () => {
  const turn = pendingTurn('user', '做一个落地页', 1234)
  assert.equal(turn.role, 'user')
  assert.equal(turn.text, '做一个落地页')
  assert.equal(turn.at, 1234)
  assert.deepEqual(turn.activity, [])
  assert.equal(turn.state, 'ok')
  assert.match(turn.id, /^local-user-1234-/)
})

test('秒表 hook 在没跑的时候只返回时间，不注册计时器', () => {
  const states = []
  const effects = []
  let cursor = 0
  const React = {
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], next => { states[index] = next }]
    },
    useEffect: effect => { effects.push(effect) },
  }
  cursor = 0
  const now = useLiveClock(React, false)
  assert.equal(typeof now, 'number')
  assert.equal(effects[0](), undefined)
})
