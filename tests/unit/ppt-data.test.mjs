/**
 * 数据与推演：读图、线性推演、写回图表。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { chartOp, dataSlides, readChart, simulate } from '../../lib/host/index.js'

const slide = {
  id: 's3',
  layout: 'chart',
  title: '季度',
  chart: { type: 'bar', categories: ['Q1', 'Q2'], series: [{ name: '收入', values: [100, 120] }, { name: '成本', values: [40, 50] }] },
}

test('读第一条序列，字段齐全才返回', () => {
  assert.deepEqual(readChart(slide), { categories: ['Q1', 'Q2'], values: [100, 120], name: '收入' })
  assert.equal(readChart({ ...slide, chart: { categories: ['Q1'] } }), null)
  assert.equal(readChart({ ...slide, chart: undefined }), null)
})

test('推演按百分比缩放，并给出合计与峰值', () => {
  const result = simulate(['Q1', 'Q2'], [100, 120], [{ name: '保守', deltaPct: 10 }, { name: '乐观', deltaPct: 25 }])
  assert.equal(result.baseTotal, 220)
  assert.equal(result.projected[0].total, 242)
  assert.equal(result.projected[1].values[1], 150)
  assert.equal(result.peak, 275)
})

test('没有情景时按基准回显，非法数值按 0', () => {
  const result = simulate(['A', 'B'], [10, Number.NaN], [])
  assert.equal(result.projected.length, 1)
  assert.equal(result.projected[0].name, '基准')
  assert.deepEqual(result.projected[0].values, [10, 0])
})

test('写回只替换第一条序列，类别与其它序列不动', () => {
  const op = chartOp(slide, [200, 240])
  assert.ok(op !== null && op.type === 'update-slide')
  const chart = op.patch.chart
  assert.deepEqual(chart.categories, ['Q1', 'Q2'])
  assert.deepEqual(chart.series[0].values, [200, 240])
  assert.deepEqual(chart.series[1].values, [40, 50])
})

test('长度不符或没有序列时不生成 op', () => {
  assert.equal(chartOp(slide, [1]), null)
  assert.equal(chartOp({ ...slide, chart: { categories: ['A'], series: [] } }, [1]), null)
})

test('可改数据的页带 1 起页号', () => {
  const list = dataSlides({ title: '稿', language: 'zh', theme: 'swiss', slides: [{ id: 'a', layout: 'cover', title: '封' }, slide] })
  assert.equal(list.length, 1)
  assert.equal(list[0].no, 2)
  assert.equal(list[0].slide.id, 's3')
})
