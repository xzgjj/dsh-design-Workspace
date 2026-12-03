/**
 * 会话分组与客户端单测（P16）。
 *
 * 纯投影只锁"顺序与折叠"；客户端用假 fetch 锁 URL、方法、请求体与坏行降级。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { collapseDrafts, groupSessions, sessionMeta, workspaceName } from '../../lib/conversation-session-model.js'
import { createSessionsClient, sessionsOf } from '../../lib/conversation-sessions.js'

function row(id, workspace, extra = {}) {
  return { id, title: `会话 ${id}`, workspace, workspaceName: workspaceName(workspace), turnCount: 2, pinned: false, archived: false, updatedAt: 1, ...extra }
}

test('工作区分组保留显式空目录，并保持宿主顺序', () => {
  const groups = groupSessions(
    [row('a', '/work/a'), row('b', ''), row('c', '/work/b')],
    ['/work/b', '/work/empty', '/work/a'],
  )
  assert.deepEqual(groups.map(group => group.name), ['b', 'empty', 'a', '未分组'])
  assert.deepEqual(groups[2].items.map(item => item.id), ['a'])
  assert.deepEqual(groups[3].items.map(item => item.id), ['b'])
  assert.deepEqual(groups[1].items, [], '刚添加的空工作区必须可见')
})

test('未分组桶合并空路径与「未分组」', () => {
  assert.equal(workspaceName(''), '未分组')
  assert.equal(workspaceName('未分组'), '未分组')
  assert.equal(workspaceName('D:\\项目\\A\\'), 'A')
})

test('空草稿只留当前或最新一条', () => {
  const drafts = [
    row('old', '', { turnCount: 0, title: '新对话', updatedAt: 10 }),
    row('new', '', { turnCount: 0, title: '新对话', updatedAt: 30 }),
    row('normal', '', { turnCount: 1 }),
  ]
  assert.deepEqual(collapseDrafts(drafts).map(item => item.id), ['new', 'normal'])
  assert.deepEqual(collapseDrafts(drafts, 'old').map(item => item.id), ['old', 'normal'])
})

test('会话副标题包含轮数与状态', () => {
  assert.equal(sessionMeta(row('a', '/x')), '2 轮')
  assert.equal(sessionMeta(row('a', '/x', { pinned: true, archived: true })), '2 轮 · 已置顶 · 已归档')
})

test('会话清单归一：缺 id 丢弃、字段缺失降级', () => {
  const list = sessionsOf({
    conversations: [
      { id: 'a', title: 'A', workspace: '/w', workspaceName: 'w', turnCount: 3, pinned: true, archived: false, updatedAt: 12 },
      { title: 'no id' },
      null,
    ],
  })
  assert.equal(list.length, 1)
  assert.equal(list[0].pinned, true)
  assert.equal(list[0].archived, false)
})

test('history 客户端：拼会话查询串、解析快照与清单', async () => {
  const calls = []
  const client = createSessionsClient({
    fetchImpl: async (url, init) => {
      calls.push([url, init])
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            conversationId: 'abc',
            title: '首页改版',
            workspace: 'D:\\w',
            workspaces: ['D:\\w'],
            turns: [{ id: 't1', role: 'user', text: '你好', at: 1 }],
            conversations: [{ id: 'abc', title: '首页改版', workspace: 'D:\\w', workspaceName: 'w', turnCount: 1, pinned: false, archived: false, updatedAt: 1 }],
          },
        }),
      }
    },
  })
  const view = await client.history('a b')
  assert.equal(calls[0][0], '/des-design/api/rea/chat/history?conversation=a%20b')
  assert.equal(view.conversationId, 'abc')
  assert.equal(view.turns.length, 1)
  assert.deepEqual(view.workspaces, ['D:\\w'])
  assert.equal(view.sessions[0].id, 'abc')
})

test('变更类动作：方法、路径与请求体', async () => {
  const calls = []
  const client = createSessionsClient({
    fetchImpl: async (url, init) => {
      calls.push([url, init])
      return { ok: true, status: 200, json: async () => ({ ok: true, data: { conversationId: 'x', turns: [], conversations: [] } }) }
    },
  })
  await client.create('D:\\w')
  await client.patch('x', { pinned: true })
  await client.remove('x y')
  await client.addWorkspace('D:\\a b')
  await client.renameWorkspace('D:\\a', 'B')
  await client.removeWorkspace('D:\\a b')
  assert.deepEqual(calls.map(call => call[0]), [
    '/des-design/api/rea/chat/history',
    '/des-design/api/rea/chat/conversation',
    '/des-design/api/rea/chat/conversation?id=x%20y',
    '/des-design/api/rea/chat/workspace',
    '/des-design/api/rea/chat/workspace',
    '/des-design/api/rea/chat/workspace?path=D%3A%5Ca%20b',
  ])
  assert.equal(calls[0][1].method, 'POST')
  assert.equal(JSON.parse(calls[0][1].body).workspace, 'D:\\w')
  assert.equal(JSON.parse(calls[1][1].body).pinned, true)
  assert.equal(calls[2][1].method, 'DELETE')
  assert.equal(JSON.parse(calls[4][1].body).name, 'B')
})

test('搜索与选目录：空结果、取消与协议错误', async () => {
  const client = createSessionsClient({
    fetchImpl: async url => {
      if (url.startsWith('/des-design/api/rea/chat/search')) {
        return { ok: true, status: 200, json: async () => ({ ok: true, data: [{ conversationId: 'a', title: 'A', workspaceName: 'w', role: 'user', snippet: '...', at: 1 }, { title: 'bad' }] }) }
      }
      if (url.includes('/folder/pick')) return { ok: true, status: 200, json: async () => ({ ok: true, data: { path: null } }) }
      return { ok: false, status: 500, json: async () => ({ ok: false, error: { message: '宿主拒绝了' } }) }
    },
  })
  const hits = await client.search('改版')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].conversationId, 'a')
  assert.equal(await client.pickFolder(), null)
  await assert.rejects(() => client.patch('x', { title: 't' }), /宿主拒绝了/)
})
