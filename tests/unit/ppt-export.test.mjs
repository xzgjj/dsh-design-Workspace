/**
 * P27-5 导出格式归一：三件产物的识别、缺失标注与体积展示。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { artifactLine, EXPORT_FORMATS, formatLabel, formatOf, missingFormats, sizeLabel } from '../../lib/host/index.js'

test('格式按扩展名判定，大小写与路径都不影响', () => {
  assert.equal(formatOf('LAST.HTML'), 'html')
  assert.equal(formatOf('C:/tmp/deck.htm'), 'html')
  assert.equal(formatOf('deck.pptx'), 'pptx')
  assert.equal(formatOf('deck.json'), 'json')
  assert.equal(formatOf('notes.txt'), 'other')
  assert.equal(formatOf('noext'), 'other')
})

test('缺件如实标出：只有 html 时缺 pptx 与 json', () => {
  assert.deepEqual(missingFormats([{ name: 'deck.html' }]), ['pptx', 'json'])
  assert.deepEqual(missingFormats([]), ['html', 'pptx', 'json'])
  assert.deepEqual(missingFormats([{ name: 'a.html' }, { name: 'a.pptx' }, { name: 'a.json' }]), [])
  assert.deepEqual(EXPORT_FORMATS, ['html', 'pptx', 'json'])
})

test('体积展示：B / KB / MB 三档，非法值给占位符', () => {
  assert.equal(sizeLabel(640), '640 B')
  assert.equal(sizeLabel(1536), '1.5 KB')
  assert.equal(sizeLabel(3 * 1024 * 1024), '3.0 MB')
  assert.equal(sizeLabel(-1), '—')
  assert.equal(sizeLabel(Number.NaN), '—')
})

test('一行产物带格式名、体积与中文标签', () => {
  const line = artifactLine({ name: 'deck.pptx', bytes: 2048 })
  assert.equal(line.format, 'pptx')
  assert.equal(line.size, '2.0 KB')
  assert.equal(line.label, 'PPTX 文稿')
  assert.equal(formatLabel('json'), 'JSON 结构')
})

