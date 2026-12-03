/**
 * `/` 菜单技能清单单测（`src/client/conversation/skills.ts`）。
 *
 * 只读 `/skills`；坏行过滤，接口失败返回空数组（菜单仍可用）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { listSkills } from '../../lib/conversation-skills.js'

test('读取 items，label 缺失回落 name', async () => {
  const rows = await listSkills(async () => ({
    ok: true,
    json: async () => ({ ok: true, data: { items: [{ name: 'design-core', label: '设计核心' }, { name: 'dsh-ppt' }, { name: '' }, 'nope'] } }),
  }))
  assert.deepEqual(rows, [{ name: 'design-core', label: '设计核心' }, { name: 'dsh-ppt', label: 'dsh-ppt' }])
})

test('非 ok 或抛错时返回空数组', async () => {
  assert.deepEqual(await listSkills(async () => ({ ok: false, json: async () => null })), [])
  assert.deepEqual(await listSkills(async () => { throw new Error('offline') }), [])
})
