/**
 * `/` 菜单技能清单单测（`src/client/conversation/skills.ts`）。
 *
 * 只读 `/skills`；坏行过滤，失败返回 `complete=false`（菜单下次重试）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { fetchSkills, listSkills } from '../../lib/conversation-skills.js'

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

test('complete 透传，描述与 modelInvocable 一并解析', async () => {
  const calls = []
  const catalog = await fetchSkills(async url => {
    calls.push(url)
    return {
      ok: true,
      json: async () => ({
        ok: true,
        data: {
          complete: false,
          items: [{ name: 'design-core', label: 'design-core', description: '核心', modelInvocable: false }],
        },
      }),
    }
  }, 'c 1')
  assert.deepEqual(calls, ['/des-design/api/skills?conversation=c%201'])
  assert.deepEqual(catalog, {
    complete: false,
    rows: [{ name: 'design-core', label: 'design-core', description: '核心', modelInvocable: false }],
  })
})

test('HTTP 失败与坏信封返回 complete=false，避免被当成已加载', async () => {
  assert.deepEqual(await fetchSkills(async () => ({ ok: false, json: async () => null })), { rows: [], complete: false })
  assert.deepEqual(await fetchSkills(async () => ({ ok: true, json: async () => ({ ok: false }) })), { rows: [], complete: false })
  assert.deepEqual(await fetchSkills(async () => { throw new Error('offline') }), { rows: [], complete: false })
})
