/**
 * 输入器 token 规则单测（P16）。
 *
 * 只测纯函数：`@` 的词边界、`/` 的句首约束、退格/光标移出后的收起、
 * 替换后的光标落点、目录优先过滤。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { filterEntries, findToken, quoteMention, replaceToken } from '../../lib/conversation-composer.js'

test('@ 只在行首或空白之后触发，邮箱片段不触发', () => {
  assert.deepEqual(findToken('@', 1), { kind: 'mention', start: 0, end: 1, query: '' })
  assert.deepEqual(findToken('请参考 @设', 6), { kind: 'mention', start: 4, end: 6, query: '设' })
  assert.deepEqual(findToken('请参考@设', 5), { kind: 'mention', start: 3, end: 5, query: '设' }, '中文后紧贴 @ 也算引用')
  assert.equal(findToken('a@b', 3), null)
  assert.equal(findToken('abc@x:', 6), null)
})

test('@ 之后出现空白就不再是引用 token', () => {
  assert.equal(findToken('@doc 后面', 7), null)
  assert.deepEqual(findToken('@doc', 4), { kind: 'mention', start: 0, end: 4, query: 'doc' })
})

test('退格删掉 @ 或光标移开时 token 消失', () => {
  assert.equal(findToken('', 0), null)
  assert.equal(findToken('请参考 ', 4), null)
  assert.deepEqual(findToken('请参考 @', 5), { kind: 'mention', start: 4, end: 5, query: '' })
})

test('/ 只在整段输入的句首触发，正文里的斜杠不触发', () => {
  assert.deepEqual(findToken('/', 1), { kind: 'slash', start: 0, end: 1, query: '' })
  assert.deepEqual(findToken('  /ppt', 6), { kind: 'slash', start: 2, end: 6, query: 'ppt' })
  assert.equal(findToken('你好 /命令', 6), null)
  assert.equal(findToken('and/or', 6), null)
})

test('替换 token 保留前后文，光标落在插入文本之后', () => {
  const hit = findToken('请参考 @设', 6)
  assert.notEqual(hit, null)
  const next = replaceToken('请参考 @设 继续', hit, '@D:\\a b\\设定.md ')
  assert.equal(next.text, '请参考 @D:\\a b\\设定.md  继续')
  assert.equal(next.caret, '请参考 @D:\\a b\\设定.md '.length)

  const slash = findToken('/pp', 3)
  assert.notEqual(slash, null)
  assert.deepEqual(replaceToken('/pp 后面', slash, '/dsh-ppt '), { text: '/dsh-ppt  后面', caret: '/dsh-ppt '.length })
})

test('含空白或引号的路径写成带引号 token', () => {
  assert.equal(quoteMention('D:\\plain\\a.md'), '@D:\\plain\\a.md')
  assert.equal(quoteMention('D:\\a b\\c.md'), '@"D:\\a b\\c.md"')
  assert.equal(quoteMention('D:\\a"b.md'), '@"D:\\a\\"b.md"')
})

test('候选过滤：目录在前、大小写不敏感、限制条数', () => {
  const entries = [
    { name: 'b.md', path: '/b.md', isDirectory: false },
    { name: 'Docs', path: '/Docs', isDirectory: true },
    { name: 'a.md', path: '/a.md', isDirectory: false },
    { name: 'Design', path: '/Design', isDirectory: true },
    { name: 'c.md', path: '/c.md', isDirectory: false },
  ]
  assert.deepEqual(filterEntries(entries, 'De').map(item => item.name), ['Design'])
  assert.deepEqual(filterEntries(entries, 'd').slice(0, 2).map(item => item.name), ['Docs', 'Design'], '目录始终排在文件前')
  assert.deepEqual(filterEntries(entries, '', 2).map(item => item.name), ['Docs', 'Design'])
})
