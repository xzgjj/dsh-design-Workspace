/**
 * 主动选择客户端单测（`src/client/conversation/questions.ts`）。
 *
 * 锁住三件事：单选/多选的答案折法、自由输入覆盖选项、`pending` 只在 `ok:true`
 * 且形状合法时返回问题；宿主异常时降级为空列表而不是抛错。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { buildAnswers, createQuestionsClient, isComplete } from '../../lib/conversation-questions.js'

const single = [{ id: 'q1', question: '要哪种版式？', header: null, multiSelect: false, options: [] }]
const multi = [{ id: 'q2', question: '要哪些页面？', header: null, multiSelect: true, options: [] }]

test('单选只取第一个选择', () => {
  assert.deepEqual(buildAnswers(single, { q1: ['A', 'B'] }), [{ id: 'q1', selected: ['A'] }])
})

test('多选保留全部选择，空值被过滤', () => {
  assert.deepEqual(buildAnswers(multi, { q2: ['封面', '', '目录'] }), [{ id: 'q2', selected: ['封面', '目录'] }])
})

test('自由输入覆盖选项；多选题保留原始选项', () => {
  assert.deepEqual(buildAnswers(single, { q1: ['A'] }, { q1: ' 都要 ' }), [{ id: 'q1', selected: [], custom: '都要' }])
  assert.deepEqual(buildAnswers(multi, { q2: ['封面'] }, { q2: '再加附录' }), [
    { id: 'q2', selected: ['封面'], custom: '再加附录' },
  ])
})

test('没选的题不提交', () => {
  assert.deepEqual(buildAnswers(single, {}), [])
})

test('isComplete：每题要么有选项要么有自由输入', () => {
  assert.equal(isComplete(single, {}), false)
  assert.equal(isComplete(single, { q1: ['A'] }), true)
  assert.equal(isComplete(single, {}, { q1: '自己写' }), true)
})

test('pending 只在 ok 且 data 合法时返回问题', async () => {
  const calls = []
  const client = createQuestionsClient({
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return { ok: true, json: async () => ({ ok: true, data: { pending: [{ type: 'question/requested', conversationId: 'c1', rpcId: 'r1', questions: [{ id: 'q1', question: '选一个', multi_select: true, options: [{ label: 'A' }, { label: 'B', description: '第二个' }] }] }] } }) }
    },
  })
  const pending = await client.pending('c1')
  assert.equal(pending.length, 1)
  assert.equal(pending[0].rpcId, 'r1')
  assert.equal(pending[0].questions[0].multiSelect, true)
  assert.deepEqual(pending[0].questions[0].options.map(option => option.label), ['A', 'B'])
  assert.equal(calls[0].url, '/des-design/api/rea/questions?conversation=c1')
})

test('pending 空会话不发请求；非 ok 响应降级为空', async () => {
  const client = createQuestionsClient({
    fetchImpl: async () => ({ ok: false, json: async () => null }),
  })
  assert.deepEqual(await client.pending(''), [])
  assert.deepEqual(await client.pending('c1'), [])
})

test('respond 发送 answers；accepted=false 视为未受理', async () => {
  const bodies = []
  const client = createQuestionsClient({
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(init.body))
      return { ok: true, json: async () => ({ ok: true, data: { accepted: bodies.length === 1 } }) }
    },
  })
  assert.equal(await client.respond('c1', 'r1', [{ id: 'q1', selected: ['A'] }]), true)
  assert.deepEqual(bodies[0], { conversationId: 'c1', rpcId: 'r1', answer: { answers: [{ id: 'q1', selected: ['A'] }] } })
  assert.equal(await client.respond('c1', 'r2', [], true), false)
  assert.deepEqual(bodies[1], { conversationId: 'c1', rpcId: 'r2', cancelled: true })
})
