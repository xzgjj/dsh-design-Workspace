/**
 * 首页对话状态机单测（`src/client/conversation/dialogue.ts`）。
 *
 * 锁 P21 修掉的三个“无反馈”：
 * 1. 回合结束后的回读不能清掉用户正在写的草稿；
 * 2. 用户停止后已生成正文要固化成「已停止」回合；
 * 3. 在途回合未结束时再发被拦住，并给出原因而不是静默丢弃。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { useDialogue } from '../../lib/conversation-dialogue.js'

function fakeReact() {
  const states = []
  const refs = []
  const effects = []
  let cursor = 0
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: initial => {
      const index = cursor++
      if (!(index in states)) states[index] = initial
      return [states[index], next => { states[index] = typeof next === 'function' ? next(states[index]) : next }]
    },
    useRef: initial => {
      const index = cursor++
      if (!(index in refs)) refs[index] = { current: initial }
      return refs[index]
    },
    useEffect: effect => {
      const index = cursor++
      if (!(index in effects)) effects[index] = effect
    },
    useLayoutEffect: effect => {
      const index = cursor++
      if (!(index in effects)) effects[index] = effect
    },
  }
  return { React, begin: () => { cursor = 0 }, effects }
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0))

const turn = (role, text, id) => ({
  id, role, text, at: 1, model: null, context: [], trace: [], stats: null,
  activity: [], state: 'ok', reason: null, truncated: false,
})

const HISTORY = { conversationId: 'c1', title: '', turns: [turn('user', '第一句', 'u1'), turn('assistant', '收到', 'a1')] }

function mount(overrides = {}) {
  const fake = fakeReact()
  const calls = []
  let deliver = () => {}
  const historyResolvers = []
  const chat = {
    loadHistory: async () => ({ conversationId: 'c1', title: '', turns: [] }),
    stream: async (message, conversationId, onFrame) => {
      calls.push({ message, conversationId })
      deliver = onFrame
      if (overrides.pending === true) {
        await new Promise(() => {})
        return
      }
      onFrame({ kind: 'done', reply: `回复${message}`, stats: null, turn: turn('assistant', `回复${message}`, `a-${message}`) })
    },
    cancel: async () => {},
    ...(overrides.chat ?? {}),
  }
  const sessions = {
    history: async () => (overrides.deferHistory === true
      ? new Promise(resolve => { historyResolvers.push(resolve) })
      : HISTORY),
    create: async () => HISTORY,
    ...(overrides.sessions ?? {}),
  }
  const deps = { React: fake.React, chat, sessions }
  let state = null
  const render = () => { fake.begin(); state = useDialogue(deps); return state }
  render()
  return {
    calls,
    render,
    state: () => state,
    runEffects: () => fake.effects.forEach(effect => effect()),
    deliver: frame => deliver(frame),
    settleHistory: (view, index = 0) => { historyResolvers[index]?.(view) },
  }
}

test('回合结束后的回读不清掉用户正在写的草稿（P21 回归）', async () => {
  const box = mount({ deferHistory: true })
  box.runEffects()
  await tick()
  box.render()
  box.state().setDraft('第一句')
  box.render()
  box.state().send()
  await tick()
  // 回读还没回来时用户继续写：这一步不能被后面的 applyHistory 清空。
  box.state().setDraft('边跑边写')
  box.settleHistory(HISTORY)
  await tick()
  box.render()
  assert.equal(box.state().draft, '边跑边写')
  assert.equal(box.state().dialogue.turns.length, 2)
})

test('停止：已生成正文固化成「已停止」回合，不丢正文', async () => {
 const box = mount({ pending: true })
 box.runEffects()
 await tick()
 box.render()
 box.state().setDraft('做一版')
 box.render()
 box.state().send()
 await tick()
 box.deliver({ kind: 'delta', text: '写到一半' })
 box.render()
 box.state().stop()
 box.render()
 const last = box.state().dialogue.turns.at(-1)
 assert.equal(last.text, '写到一半')
 assert.equal(last.state, 'interrupted')
 assert.equal(box.state().busy, false)
})

test('在途回合未结束时再发被拦住并给出原因（P21 回归）', async () => {
 const box = mount({ pending: true })
 box.runEffects()
 await tick()
 box.render()
 box.state().setDraft('第一条')
 box.render()
 box.state().send()
 await tick()
 box.state().setDraft('第二条')
 box.render()
 box.state().send()
 box.render()
 assert.equal(box.calls.length, 1)
 assert.equal(box.state().failure.code, 'BUSY')
})

test('出错帧保留部分正文，并报 STREAM 原因', async () => {
 const box = mount({ pending: true })
 box.runEffects()
 await tick()
 box.render()
 box.state().setDraft('第一条')
 box.render()
 box.state().send()
 await tick()
 box.deliver({ kind: 'delta', text: '部分回答' })
 box.deliver({ kind: 'error', code: 'STREAM', message: '上游断开' })
 box.render()
 const last = box.state().dialogue.turns.at(-1)
 assert.equal(last.text, '部分回答')
 assert.equal(last.state, 'error')
 assert.equal(box.state().failure.code, 'STREAM')
})

test('回读期间又发了一条：旧快照被丢弃，不覆盖新回合（P21 回归）', async () => {
 const box = mount({ deferHistory: true })
 box.runEffects()
 await tick()
 box.render()
 box.state().setDraft('第一条')
 box.render()
 box.state().send()
 await tick()
 box.render()
 box.state().setDraft('第二条')
 box.render()
 box.state().send()
 await tick()
 box.render()
 assert.equal(box.state().dialogue.turns.length, 4)
 // 第一条回合的回读现在才回来：不能把四条回合重置成两条。
 box.settleHistory(HISTORY, 0)
 await tick()
 box.render()
 assert.equal(box.state().dialogue.turns.length, 4)
})
