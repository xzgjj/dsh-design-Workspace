/**
 * 发送端口（P17）：web 域只交提示词，会话由 ChatClient 负责。
 *
 * 这里用假客户端锁住三条路径：正常完成、宿主报错、没有会话/没有完成。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createChatDispatch } from '../../lib/web-dispatch.js'

function fakeChat(options = {}) {
  const calls = { history: 0, stream: [] }
  return {
    calls,
    async loadHistory() {
      calls.history += 1
      return { conversationId: options.conversationId ?? 'c-1', turns: [] }
    },
    async stream(message, conversationId, onFrame) {
      calls.stream.push({ message, conversationId })
      for (const frame of options.frames ?? [{ kind: 'done' }]) onFrame(frame)
    },
  }
}

test('正常回合：提示词原样交给当前会话，返回成功', async () => {
  const chat = fakeChat()
  const dispatch = createChatDispatch(chat)
  const result = await dispatch('[网页批注] 页面：A\n1) 点选 (0.1,0.2)｜说明：标题太小')
  assert.equal(result.ok, true)
  assert.equal(result.message, '')
  assert.equal(chat.calls.history, 1)
  assert.deepEqual(chat.calls.stream, [{ message: '[网页批注] 页面：A\n1) 点选 (0.1,0.2)｜说明：标题太小', conversationId: 'c-1' }])
})

test('宿主报错：把原错误文案带回，不假装成功', async () => {
  const dispatch = createChatDispatch(fakeChat({ frames: [{ kind: 'error', code: 'MODEL_DOWN', message: '模型不可用' }] }))
  const result = await dispatch('批注')
  assert.equal(result.ok, false)
  assert.equal(result.message, '模型不可用')
})

test('没有 done 帧：按未完成处理，提示重试', async () => {
  const dispatch = createChatDispatch(fakeChat({ frames: [{ kind: 'text', text: '半截' }] }))
  const result = await dispatch('批注')
  assert.equal(result.ok, false)
  assert.match(result.message, /没有完成/)
})

test('没有会话：不发起 stream，给出可执行提示', async () => {
  const chat = fakeChat({ conversationId: '  ' })
  const result = await createChatDispatch(chat)('批注')
  assert.equal(result.ok, false)
  assert.match(result.message, /先在首页开始一段对话/)
  assert.equal(chat.calls.stream.length, 0)
})

test('空提示词不发', async () => {
  const chat = fakeChat()
  const result = await createChatDispatch(chat)('   ')
  assert.equal(result.ok, false)
  assert.equal(chat.calls.history, 0)
})

test('取历史抛错：折成可读失败，不抛出', async () => {
  const chat = {
    async loadHistory() {
      throw new Error('history 500')
    },
    async stream() {},
  }
  const result = await createChatDispatch(chat)('批注')
  assert.equal(result.ok, false)
  assert.equal(result.message, 'history 500')
})
