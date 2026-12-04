/**
 * 工位保存与动作单测（P31-C7）。
 *
 * 锁三件事：文字工位没工程时不发保存请求、提示文案不变；保存成功回填 revision 与基线；
 * 检查只把 error 级问题报给用户，warn 不打扰。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { useSaveAsWork, useStationSave, useStationAutosave } from '../../lib/station-save.js'
import { useStationCheck } from '../../lib/station-actions.js'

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
 }
 return { React, begin: () => { cursor = 0 }, effects }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function stationState(overrides = {}) {
 const calls = { project: [], notice: [] }
 const state = {
  project: { meta: { id: 'p1', title: '落地页', revision: 3, updatedAt: 1 }, workspace: '', payload: undefined },
  payload: { kind: 'card', cards: { width: 320, height: 240, cards: [] } },
  selected: 'p1',
  notice: '',
  lastSavedRef: { current: '' },
  setProject: next => { calls.project.push(next) },
  setNotice: text => { calls.notice.push(text) },
  setPayload: () => undefined,
  setSelected: () => undefined,
  fail: error => { calls.notice.push(String(error)) },
  reload: async () => undefined,
  ...overrides,
 }

 return { state, calls }
}

function depsOf(react, overrides = {}) {
 const sends = []
 return {
  sends,
  deps: {
   React: react,
   t: text => text,
   kind: 'card',
   store: { get: () => ({ selectedProject: 'p1' }), setSelectedProject: id => sends.push(['selected', id]) },
   client: {
    save: async (projectId, revision, payload) => {
     sends.push(['save', projectId, revision, payload])
     return { revision: revision + 1 }
    },
    load: async () => { throw new Error('不该载入') },
    create: async (kind, title, payload) => {
     sends.push(['create', kind, title, payload])
     return { meta: { id: 'p2' } }
    },
    check: async () => ({ ok: true, issues: [] }),
   },
   fetchImpl: async () => { throw new Error('不该发请求') },
   ...overrides,
  },
 }
}

test('文字工位没有工程时保存只给提示，不发请求', async () => {
 const fake = fakeReact()
 const { state, calls } = stationState({ project: null })
 const { deps, sends } = depsOf(fake.React, { kind: 'text' })

 const saver = useStationSave(deps, '', state)
 await saver.save()

 assert.deepEqual(sends, [])
 assert.deepEqual(calls.notice, ['文字工位先点「存为作品」才会创建工程'])
})

test('保存成功后回填 revision 与已保存基线', async () => {
 const fake = fakeReact()
 const { state, calls } = stationState()
 const { deps, sends } = depsOf(fake.React)

 const saver = useStationSave(deps, 'p1', state)
 await saver.save()

 assert.equal(sends.length, 1)
 assert.equal(sends[0][0], 'save')
 assert.equal(sends[0][2], 3)
 assert.equal(state.lastSavedRef.current, JSON.stringify(state.payload))
 assert.equal(calls.project.at(-1).meta.revision, 4)
 assert.deepEqual(calls.notice, ['已保存 · R4'])
})

test('自动保存只在卡片载荷变化后触发一次', async () => {
 const fake = fakeReact()
 const { state } = stationState()
 const saves = []
 const { deps } = depsOf(fake.React)
 const run = () => state.lastSavedRef.current

 state.lastSavedRef.current = JSON.stringify(state.payload)
 useStationAutosave(deps, state, async () => { saves.push(run()) })
 const effect = fake.effects.at(-1)

 effect()
 await sleep(700)
 assert.equal(saves.length, 0, '载荷未变时不该写盘')

 // 载荷变了等于重新渲染：新一次钩子调用才会拿到新载荷。
 state.payload = { kind: 'card', cards: { width: 320, height: 240, cards: [{ id: 'c1' }] } }
 const rerender = fakeReact()
 useStationAutosave({ ...deps, React: rerender.React }, state, async () => { saves.push(run()) })
 rerender.effects.at(-1)()
 await sleep(700)
 assert.equal(saves.length, 1)
})

test('检查只汇总 error 级问题，通过时给固定文案', async () => {
 const fake = fakeReact()
 const { state, calls } = stationState()
 const reports = [
  { ok: false, issues: [{ level: 'error', message: '缺标题' }, { level: 'warn', message: '字号偏小' }] },
  { ok: true, issues: [] },
 ]
 let index = 0
 const { deps } = depsOf(fake.React, { kind: 'page', client: { check: async () => reports[index++] } })

 const check = useStationCheck(deps, 'p1', state)
 await check.runCheck()
 await check.runCheck()

 assert.deepEqual(calls.notice, ['缺标题', '检查通过'])
})

test('文字存为作品：标题取首个非空行，创建后选中新工程', async () => {
 const fake = fakeReact()
 const payload = { kind: 'text', text: { source: '\n\n  季度复盘草稿 \n第二段', style: {} } }
 const { state, calls } = stationState({ payload })
 const { deps, sends } = depsOf(fake.React, { kind: 'text' })
 let busy = false
 const work = useSaveAsWork(deps, state, false, next => { busy = next })

 await work.saveAsWork()

 assert.deepEqual(sends[0], ['create', 'text', '  季度复盘草稿 ', payload])
 assert.deepEqual(sends[1], ['selected', 'p2'])
 assert.deepEqual(calls.notice, ['已存为作品'])
 assert.equal(busy, false)
})
