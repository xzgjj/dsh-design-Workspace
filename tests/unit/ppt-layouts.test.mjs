/**
 * 版式目录与工具建稿解析（P33）：两条都只认字面契约。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { LAYOUT_GROUPS, LAYOUT_OPTIONS, projectFromTool } from '../../lib/host/index.js'

test('版式目录 id 唯一、分组合法、含封面与引言', () => {
 const ids = LAYOUT_OPTIONS.map(option => option.id)
 assert.equal(new Set(ids).size, ids.length)
 assert.ok(ids.includes('cover'))
 assert.ok(ids.includes('quote'))
 assert.ok(ids.includes('matrix'))
 assert.ok(ids.includes('sankey'))
 // dsh-ppt 原稿的图谱类关键版式一个不落。
 assert.ok(ids.includes('harvey'))
 assert.ok(ids.includes('tam'))
 assert.ok(ids.includes('mermaid'))
 assert.ok(LAYOUT_OPTIONS.length >= 34)
 for (const option of LAYOUT_OPTIONS) {
  assert.ok(LAYOUT_GROUPS.includes(option.group), option.id)
  assert.ok(option.label.length > 0)
  assert.match(option.id, /^[a-z][a-z-]*$/u)
 }
})

test('工具建稿：只认工程类工具返回的 projectId', () => {
 assert.deepEqual(projectFromTool('ppt_create', '{"projectId":"des-abc123","kind":"ppt"}'), { id: 'des-abc123', kind: 'ppt' })
 assert.deepEqual(projectFromTool('web_page_create', '{"projectId":"des-xyz789","kind":"page"}'), { id: 'des-xyz789', kind: 'page' })
 // 非工程类工具即使带同名字段也不认，避免误跳页。
 assert.equal(projectFromTool('read_file', '{"projectId":"des-abc123","kind":"ppt"}'), null)
 assert.equal(projectFromTool('ppt_create', '{"kind":"ppt"}'), null)
 assert.equal(projectFromTool('ppt_create', '{"projectId":"../etc","kind":"ppt"}'), null)
 assert.equal(projectFromTool(undefined, '{"projectId":"des-abc123","kind":"ppt"}'), null)
})
