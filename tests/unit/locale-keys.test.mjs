/**
 * 语言包键一致性：中英两份必须一一对应，避免英文界面回落成 key。
 *
 * 只比较扁平化后的键；允许译文本不同，但不允许缺键。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

function flatten(value, prefix = '') {
 if (typeof value !== 'object' || value === null) return [prefix]
 return Object.entries(value).flatMap(([key, child]) => flatten(child, prefix === '' ? key : `${prefix}.${key}`))
}

function readKeys(name) {
 const raw = JSON.parse(readFileSync(join(ROOT, 'locale', `${name}.json`), 'utf8'))
 return flatten(raw).sort()
}

test('中英语言包键完全一致', () => {
 assert.deepEqual(readKeys('zh'), readKeys('en'))
})

test('语言包没有空键或空译文', () => {
 for (const name of ['zh', 'en']) {
  const raw = JSON.parse(readFileSync(join(ROOT, 'locale', `${name}.json`), 'utf8'))
  const rows = Object.entries(raw).flatMap(([key, value]) => (typeof value === 'object' && value !== null ? Object.entries(value).map(([child, text]) => [`${key}.${child}`, text]) : []))
  for (const [key, text] of rows) {
   if (typeof text === 'object') continue
   assert.equal(String(text).trim() === '', false, `${name}.${key} 为空`)
  }
 }
})
