/**
 * 客户端语言包完整性（P36）。
 *
 * 主表按 400 行门限拆成 shell / settings 两片，再与画布片合并；拆片最容易
 * 犯的错是"某条键只留在一边"。这里直接从源码抽键，比对中英两侧集合。
 *
 * 只看键集合与空值，不比对译文——文案本身允许不同。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../../src/client/', import.meta.url)

function readKeys(name) {
  const text = readFileSync(fileURLToPath(new URL(name, ROOT)), 'utf8')
  const keys = []
  for (const line of text.split('\n')) {
    const match = /^\s*'([^']+)':\s*(.*)$/.exec(line)
    if (match === null) continue
    keys.push(match[1])
  }
  return keys
}

function readValues(name) {
  const text = readFileSync(fileURLToPath(new URL(name, ROOT)), 'utf8')
  const rows = []
  for (const line of text.split('\n')) {
    const match = /^\s*'([^']+)':\s*'(.*)',$/.exec(line)
    if (match === null) continue
    rows.push([match[1], match[2]])
  }
  return rows
}

const PAIRS = [
  ['locale-en-shell.ts', 'locale-zh-shell.ts'],
  ['locale-en-settings.ts', 'locale-zh-settings.ts'],
]

test('每个分片内没有重复键（拆片不能把同一条键抄两份）', () => {
  for (const [en, zh] of PAIRS) {
    for (const file of [en, zh]) {
      const keys = readKeys(file)
      assert.ok(keys.length > 100, `${file} 应该是一大段词条`)
      assert.equal(new Set(keys).size, keys.length, `${file} 出现重复键`)
    }
  }
})

test('中英两侧键集合逐片一致', () => {
  for (const [en, zh] of PAIRS) {
    assert.deepEqual(readKeys(en).sort(), readKeys(zh).sort(), `${en} / ${zh} 键不一致`)
  }
})

test('没有空译文或空键', () => {
  for (const [en, zh] of PAIRS) {
    for (const file of [en, zh]) {
      for (const [key, value] of readValues(file)) {
        assert.notEqual(key.trim(), '', `${file} 有空键`)
        assert.notEqual(value.trim(), '', `${file}:${key} 译文为空`)
      }
    }
  }
})

test('中英主表合起来覆盖画布片之外的完整键面（抽查首尾）', () => {
  const en = readKeys('locale-en-shell.ts').concat(readKeys('locale-en-settings.ts'))
  assert.ok(en.includes('tab.label'), '首条键在 shell 片')
  assert.ok(en.includes('start.composer.offline'), '末条键在 settings 片')
})
