/**
 * 工位统一工作台布局（P18）。
 *
 * 锁截图里的两条硬约束：输入卡停到底部给流式消息让位，工作区浮在右上；
 * 首页与 PPT 工位共用同一套 `.dsd-ws-pop`，窄屏也不能把面板藏掉。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const BUNDLE = new URL('../../lib/client.js', import.meta.url)

async function sourceOf() {
  return readFile(BUNDLE, 'utf8')
}

function ruleOf(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`, 'gu')
  return [...source.matchAll(pattern)].map(match => match[1]).join(';')
}

test('对话打开时工位输入卡贴底，正文让出高度', async () => {
  const source = await sourceOf()
  const dock = ruleOf(source, '.dsd-station[data-chat="true"] .dsd-station-chat')
  assert.match(dock, /margin-top: auto/)
  assert.match(dock, /flex: 1/)
  assert.match(dock, /min-height: 240px/)
  const main = ruleOf(source, '.dsd-station[data-chat="true"] .dsd-station-main')
  assert.match(main, /max-height: 42%/)
})

test('工作区面板固定在工位右上，窄屏仍显示', async () => {
  const source = await sourceOf()
  const pop = ruleOf(source, '.dsd-ws-pop')
  assert.match(pop, /position: absolute/)
  assert.match(pop, /top: 56px/)
  assert.match(pop, /right: 16px/)
  const side = ruleOf(source, '.dsd-ws-pop .dsdc-side')
  assert.match(side, /display: flex/)
})

test('网页工位（P28）左栏只有对话，正文让位给右侧浏览器', async () => {
  const source = await sourceOf()
  const main = ruleOf(source, '.dsd-station[data-kind="page"][data-chat="true"] .dsd-station-main')
  assert.match(main, /display: none/)
  const chat = ruleOf(source, '.dsd-station[data-kind="page"][data-chat="true"] .dsd-station-chat')
  assert.match(chat, /min-height: 0/)
  assert.match(chat, /border-top: 0/)
})

test('PPT 工位把对话排到最后一行，消息流可伸展', async () => {
  const source = await sourceOf()
  const grid = ruleOf(source, '.dsd-ppt[data-chat="true"]')
  assert.match(grid, /auto minmax\(0, 1fr\) minmax\(240px, 44vh\)/)
  const thread = /\.dsd-ppt-chat \.dsdc-inline \.dsdc-thread[^{]*\{([^}]*)\}/u.exec(source)?.[1] ?? ''
  assert.match(thread, /flex: 1/)
  assert.match(thread, /max-height: none/)
})

test('开始页占满可视高度，输入卡沉底且工作区在右上', async () => {
  const source = await sourceOf()
  const fill = ruleOf(source, '.dsd-start-fill')
  assert.match(fill, /min-height: calc\(100vh - 140px\)/)
  assert.match(fill, /position: relative/)
  const pop = ruleOf(source, '.dsd-start-fill .dsd-ws-pop')
  assert.match(pop, /top: 58px/)
  assert.match(pop, /right: 0/)
  const chat = ruleOf(source, '.dsd-start-chat .dsdc-inline .dsdc-thread')
  assert.match(chat, /flex: 1/)
  assert.match(chat, /max-height: none/)
  assert.match(chat, /min-height: 0/)
  const trigger = ruleOf(source, '.dsd-start-workspace')
  assert.match(trigger, /margin-left: auto/)
})
