/**
 * 技能清单解析纯函数单测（P32-S4）。
 *
 * `fetchSkills` 拆出 `skillQuery` / `skillRowOf` / `parseSkillCatalog` 后，
 * 解析规则可以脱离 fetch 直接钉住。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { parseSkillCatalog, skillQuery, skillRowOf } from '../../lib/conversation-skills.js'

test('查询串：空参数省略，有参数编码', () => {
  assert.equal(skillQuery(), '')
  assert.equal(skillQuery('', ''), '')
  assert.equal(skillQuery('c 1'), 'conversation=c%201')
  assert.equal(skillQuery(undefined, 'page'), 'station=page')
  assert.equal(skillQuery('c1', 'card'), 'conversation=c1&station=card')
})

test('单行规范化：坏行返回 null，label 缺失回落 name', () => {
  assert.equal(skillRowOf('nope'), null)
  assert.equal(skillRowOf(null), null)
  assert.equal(skillRowOf({ name: '' }), null)
  assert.deepEqual(skillRowOf({ name: 'dsh-ppt' }), { name: 'dsh-ppt', label: 'dsh-ppt' })
  assert.deepEqual(skillRowOf({ name: 'core', label: '核心', pinned: false, modelInvocable: 'yes' }), { name: 'core', label: '核心' })
  assert.deepEqual(
    skillRowOf({ name: 'core', label: '核心', description: '说明', modelInvocable: true, pinned: true }),
    { name: 'core', label: '核心', description: '说明', modelInvocable: true, pinned: true },
  )
})

test('整包解析：信封不对返回空且 complete=false', () => {
  assert.deepEqual(parseSkillCatalog(null), { rows: [], complete: false })
  assert.deepEqual(parseSkillCatalog({ ok: false, data: { items: [] } }), { rows: [], complete: false })
  assert.deepEqual(parseSkillCatalog({ ok: true, data: {} }), { rows: [], complete: false })
})

test('整包解析：置顶排序、坏行过滤、complete 透传', () => {
  const view = parseSkillCatalog({
    ok: true,
    data: {
      complete: false,
      items: [{ name: 'a' }, { name: 'b', pinned: true }, 'bad'],
    },
  })
  assert.equal(view.complete, false)
  assert.deepEqual(view.rows.map(row => row.name), ['b', 'a'])
})
