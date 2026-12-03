/**
 * 开始页两栏布局（P19-1）。
 *
 * 锁三条：① 左对话右新建的两列网格；② 新建入口在右栏顶部而不是输入卡里；
 * ③ 右栏内联表单是自上而下的列，窄屏回落单列。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

async function sourceOf() {
  return readFile(BUNDLE, 'utf8')
}

/** 取某个选择器的全部规则体（同一选择器在 @media 里会再出现一次）。 */
function rulesOf(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(?:^|\\n)[ \\t]*${escaped}\\s*\\{([^}]*)\\}`, 'gu')
  return [...source.matchAll(pattern)].map(match => match[1] ?? '')
}

function firstRule(source, selector) {
  return rulesOf(source, selector)[0] ?? ''
}

test('开始页是左对话、右新建的两列网格', async () => {
  const source = await sourceOf()
  const split = firstRule(source, '.dsd-page-start.dsd-start-split')
  assert.match(split, /display: grid/)
  assert.match(split, /grid-template-columns: minmax\(0, 1fr\) minmax\(340px, 400px\)/)
  const main = firstRule(source, '.dsd-start-main')
  assert.match(main, /position: relative/, '工作区浮层要锚在左列，不能盖住右栏')
  assert.match(main, /flex-direction: column/)
})

test('新建入口在右栏顶部，表单在右栏自上而下铺开', async () => {
  const source = await sourceOf()
  const rail = firstRule(source, '.dsd-start-rail')
  assert.match(rail, /position: sticky/)
  assert.match(rail, /flex-direction: column/)
  assert.match(rail, /max-height: calc\(100vh - 120px\)/)
  const head = firstRule(source, '.dsd-start-rail-head')
  assert.match(head, /justify-content: space-between/)
  const panel = firstRule(source, '.dsd-new-panel')
  assert.match(panel, /display: flex/)
  assert.match(panel, /flex-direction: column/)
})

test('输入卡不再有「新建」次按钮，遮罩弹窗只在 dialog 变体出现', async () => {
  const source = await sourceOf()
  assert.doesNotMatch(source, /\.dsdc-inline \.dsdc-ghost\s*\{/, '输入卡不再给次按钮留样式，新建只剩右栏这一个入口')
  const overlay = firstRule(source, '.dsd-new-overlay')
  assert.match(overlay, /position: fixed/, 'dialog 变体仍是居中遮罩，不参与右栏布局')
})

test('窄屏回落单列，右栏取消吸顶', async () => {
  const source = await sourceOf()
  const splitRules = rulesOf(source, '.dsd-page-start.dsd-start-split')
  assert.equal(splitRules.length, 2, '应有一条基础规则和一条窄屏回落')
  assert.match(splitRules[1], /grid-template-columns: minmax\(0, 1fr\);/)
  const railRules = rulesOf(source, '.dsd-start-rail')
  assert.match(railRules[1], /position: static/)
})
