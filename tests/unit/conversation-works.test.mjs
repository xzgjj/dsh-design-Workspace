/**
 * 作品列表客户端单测（`src/client/conversation/works.ts`）。
 *
 * 面板只读摘要：缺 id 的行丢弃，缺标题回落"未命名作品"，数字字段缺失为 0。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createWorksClient } from '../../lib/conversation-works.js'

test('list 归一作品摘要并保留顺序', async () => {
  let url = ''
  const client = createWorksClient({
    fetchImpl: async target => {
      url = target
      return {
        ok: true,
        json: async () => ({
          ok: true,
          data: {
            items: [
              { id: 'p1', title: 'Q3 复盘', kind: 'ppt', updatedAt: 100, slideCount: 8 },
              { id: '', title: '丢弃' },
              { id: 'p2' },
            ],
          },
        }),
      }
    },
  })
  const rows = await client.list(3)
  assert.equal(url, '/des-design/api/projects?limit=3')
  assert.deepEqual(rows.map(row => row.id), ['p1', 'p2'])
  assert.equal(rows[1].title, '未命名作品')
  assert.equal(rows[1].slideCount, 0)
  assert.equal(rows[0].updatedAt, 100)
})

test('list 在宿主异常时抛错，交给面板降级', async () => {
  const client = createWorksClient({ fetchImpl: async () => ({ ok: false, status: 500, json: async () => null }) })
  await assert.rejects(() => client.list(), /projects 500/)
})
