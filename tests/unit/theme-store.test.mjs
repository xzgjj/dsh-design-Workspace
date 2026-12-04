/**
 * 工作区自定义风格存储（`ThemeStore`）单测。
 *
 * 覆盖：缺文件当空表、坏 JSON 自愈、非法令牌被拒、数量上限、串行写不互相覆盖。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ThemeStore, normalizeTheme } from '../../lib/host/index.js'

const OK = { name: '夜间', accent: '#0057B8', bg: '#0F172A', fg: '#F4F6F9', headingFont: 'Inter', bodyFont: 'Inter' }

async function withStore(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-theme-'))
  try {
    await run({ store: new ThemeStore(dir), dir })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('文件不存在：列表为空，不报错', async () => {
  await withStore(async ({ store }) => {
    assert.deepEqual(await store.list(), [])
  })
})

test('文件坏掉：列表自愈为空，下一次写入覆盖坏内容', async () => {
  await withStore(async ({ store, dir }) => {
    await writeFile(join(dir, 'ppt-themes.json'), '{"items":[', 'utf8')
    assert.deepEqual(await store.list(), [])
    const created = await store.create(OK)
    assert.match(created.id, /^ws-/)
    assert.equal((await store.list()).length, 1)
  })
})

test('非法令牌：颜色与字体逐个拒，消息指向字段', () => {
  assert.throws(() => normalizeTheme({ ...OK, accent: 'blue' }), /accent/)
  assert.throws(() => normalizeTheme({ ...OK, bodyFont: '<script>' }), /bodyFont/)
  assert.throws(() => normalizeTheme({ ...OK, name: '' }), /主题名/)
})

test('上限 24 套：第 25 套被拒，已存的不受影响', async () => {
  await withStore(async ({ store }) => {
    for (let index = 0; index < 24; index += 1) await store.create({ ...OK, name: `风格 ${index}` })
    await assert.rejects(() => store.create({ ...OK, name: '第二十五' }), /最多保存/)
    assert.equal((await store.list()).length, 24)
  })
})

test('并发新建：串行写不丢条目', async () => {
  await withStore(async ({ store }) => {
    await Promise.all(Array.from({ length: 5 }, (_, index) => store.create({ ...OK, name: `并发 ${index}` })))
    assert.equal((await store.list()).length, 5)
  })
})
