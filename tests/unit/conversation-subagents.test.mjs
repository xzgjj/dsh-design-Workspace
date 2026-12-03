/**
 * 子代理客户端单测（`src/client/conversation/subagents.ts`）。
 *
 * 宿主没挂服务时 supported=false，不伪造空成功；列表按 id 过滤非法行。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { cancelSubagent, listSubagents } from '../../lib/conversation-subagents.js'

test('解析 supported/rows/depth/status，缺 id 丢弃', async () => {
  const view = await listSubagents(async () => ({
    ok: true,
    json: async () => ({
      ok: true,
      data: {
        supported: true,
        maxDepth: 3,
        maxParallel: 2,
        subagents: [
          { id: 's1', name: 'a/b', status: 'running', depth: 1, hasChildren: true },
          { id: '', name: 'drop' },
          { id: 's2', status: 'weird', depth: 2 },
        ],
      },
    }),
  }), 'c1')
  assert.equal(view.supported, true)
  assert.equal(view.maxDepth, 3)
  assert.deepEqual(view.rows.map(row => row.id), ['s1', 's2'])
  assert.equal(view.rows[1].status, 'inactive')
  assert.equal(view.rows[0].description, null)
})

test('失败时带原因，界面据此说明"读取失败"而不是"未启用"', async () => {
  const view = await listSubagents(async () => ({
    ok: false,
    status: 500,
    json: async () => ({ error: { message: 'session x not found' } }),
  }), 'c1')
  assert.equal(view.supported, false)
  assert.equal(view.reason, 'session x not found')
  assert.deepEqual(view.rows, [])
})

test('cancel 返回宿主是否受理', async () => {
  assert.equal(await cancelSubagent(async () => ({ ok: true, json: async () => ({ ok: true }) }), 's1'), true)
  assert.equal(await cancelSubagent(async () => ({ ok: false, json: async () => null }), 's1'), false)
})
