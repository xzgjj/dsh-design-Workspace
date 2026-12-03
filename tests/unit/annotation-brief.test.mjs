/**
 * 批注提示词（P17）：模型只看这段文本，坐标与说明必须无歧义。
 *
 * 锁住四件事：排序稳定、两种模式写法正确、空说明有明确文案、超长截断。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { BRIEF_NOTE_MAX, BRIEF_TEXT_MAX, renderAnnotationBrief } from '../../lib/annotation-brief.js'

function makeItem(seq, overrides = {}) {
  return {
    id: `a-${String(seq)}`,
    seq,
    projectId: 'des-sample',
    page: 'page.html',
    mode: 'region',
    anchor: { box: { x: 0.1204, y: 0.38, w: 0.52, h: 0.14 }, text: '本季度交付了三条主线', selector: 'h2' },
    note: '结论提前',
    createdAt: '2026-12-03T00:00:00.000Z',
    ...overrides,
  }
}

test('没有批注：返回空串，调用方据此禁用发送', () => {
  assert.equal(renderAnnotationBrief({ pageTitle: '页面', items: [] }), '')
})

test('按 seq 升序，不按数组顺序', () => {
  const brief = renderAnnotationBrief({ pageTitle: '季度复盘', items: [makeItem(3), makeItem(1), makeItem(2)] })
  const lines = brief.split('\n')
  assert.equal(lines[0], '[网页批注] 页面：季度复盘')
  assert.match(lines[1], /^1\) 框选/)
  assert.match(lines[2], /^2\) 框选/)
  assert.match(lines[3], /^3\) 框选/)
})

test('框选给四角、点选只给点，坐标去尾零', () => {
  const region = renderAnnotationBrief({ pageTitle: 'A', items: [makeItem(1)] })
  assert.ok(region.includes('框选 (0.12,0.38)–(0.64,0.52)'))
  const point = renderAnnotationBrief({ pageTitle: 'A', items: [makeItem(1, { mode: 'point', anchor: { box: { x: 0.5, y: 0.25, w: 0, h: 0 } } })] })
  assert.ok(point.includes('点选 (0.5,0.25)'))
  assert.equal(point.includes('–'), false)
})

test('空说明写成"仅位置"，不留空白字段', () => {
  const brief = renderAnnotationBrief({ pageTitle: 'A', items: [makeItem(1, { note: '   ' })] })
  assert.match(brief, /说明：仅位置，无文字说明/)
  assert.equal(brief.includes('说明：\n'), false)
})

test('文本与说明按上限截断，带省略号', () => {
  const longText = '字'.repeat(BRIEF_TEXT_MAX + 20)
  const longNote = '说明'.repeat(BRIEF_NOTE_MAX)
  const brief = renderAnnotationBrief({ pageTitle: 'A', items: [makeItem(1, { anchor: { box: { x: 0, y: 0, w: 0.1, h: 0.1 }, text: longText }, note: longNote })] })
  assert.equal(brief.includes('字'.repeat(BRIEF_TEXT_MAX + 1)), false)
  assert.ok(brief.includes(`${'字'.repeat(BRIEF_TEXT_MAX)}…`))
  assert.ok(brief.includes(`${'说明'.repeat(BRIEF_NOTE_MAX / 2)}…`))
})

test('页面地址可选：有则附在标题后，无则不出现空括号', () => {
  const withUrl = renderAnnotationBrief({ pageTitle: 'A', pageUrl: 'https://x.test/p.html', items: [makeItem(1)] })
  assert.ok(withUrl.includes('页面：A（https://x.test/p.html）'))
  const without = renderAnnotationBrief({ pageTitle: 'A', items: [makeItem(1)] })
  assert.equal(without.split('\n')[0], '[网页批注] 页面：A')
})
