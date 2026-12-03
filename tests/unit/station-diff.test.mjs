/**
 * 文字工位逐段取舍：采用改写、还原原文、删除新增段后重新 diff。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { chooseSegment, diffParagraphs } from '../../lib/host/index.js'

function text() {
 const source = '第一段\n第二段'
 const rewritten = '第一段\n第二段改写'
 return { source, rewritten, segments: diffParagraphs(source, rewritten) }
}

test('采用改写后正文保留新段落', () => {
 const value = text()
 const replace = value.segments.find(segment => segment.kind === 'replace')
 assert.ok(replace)
 const next = chooseSegment(value, replace, 'after')
 assert.equal(next.rewritten, '第一段\n\n第二段改写')
 assert.deepEqual(next.segments.map(segment => segment.kind), ['keep', 'keep'])
})

test('还原原文后 diff 回到 keep', () => {
 const value = text()
 const replace = value.segments.find(segment => segment.kind === 'replace')
 assert.ok(replace)
 const next = chooseSegment(value, replace, 'before')
 assert.equal(next.rewritten, '第一段\n\n第二段')
 assert.equal(next.segments.length, 2)
})

test('删除新增段会从改写正文移除该段', () => {
 const value = { source: '第一段', rewritten: '第一段\n新增段', segments: diffParagraphs('第一段', '第一段\n新增段') }
 const added = value.segments.find(segment => segment.kind === 'add')
 assert.ok(added)
 const next = chooseSegment(value, added, 'before')
 assert.equal(next.rewritten, '第一段')
})
