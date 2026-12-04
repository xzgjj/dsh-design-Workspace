/**
 * 对话内提问定位（P25）。
 *
 * 三个点只指向当前对话里的用户提问：上一个 / 当前 / 下一个，
 * 不读取会话列表，也不跨对话切换。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { questionOf, activeQuestionAt } from '../../lib/conversation-question-nav.js'

const turn = (id, role, text) => ({ id, role, text, createdAt: 0 })

test('只把用户提问纳入定位，助手回复不计', () => {
  const turns = [
    turn('a', 'user', '第一个问题'),
    turn('b', 'assistant', '回答'),
    turn('c', 'user', '  第二个问题  '),
    turn('d', 'assistant', ''),
    turn('e', 'user', ''),
  ]
  const questions = questionOf(turns)
  assert.deepEqual(questions.map(item => item.id), ['a', 'c'], '空提问不进导航')
  assert.equal(questions[1].text, '第二个问题', '首尾空白被裁掉')
})

test('滚动位置落在某条提问上时高亮该提问', () => {
  const tops = [0, 320, 910, 1400]
  assert.equal(activeQuestionAt(tops, 0), 0)
  assert.equal(activeQuestionAt(tops, 300), 0, '还没到下一题的 18px 探针')
  assert.equal(activeQuestionAt(tops, 330), 1)
  assert.equal(activeQuestionAt(tops, 900), 2)
  assert.equal(activeQuestionAt(tops, 5000), 3, '滚到底部时停在最后一题')
})

test('空对话与单提问的边界', () => {
  assert.equal(activeQuestionAt([], 0), 0, '没有提问时下标为 0，渲染层据此隐藏')
  assert.equal(activeQuestionAt([12], 0), 0)
})
