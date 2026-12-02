/**
 * 引擎适配层：根探测、能力表、build 参数与缺引擎的错误码。
 *
 * 不启动真实 dsh-ppt；注入模块只验证"我们怎么调"，避免测试依赖用户 profile。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createEngine, findEngineRoot } from '../../lib/host/index.js'

async function withRoot(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsd-engine-'))
  await mkdir(join(root, 'skills', 'dsh-ppt', 'scripts'), { recursive: true })
  await writeFile(join(root, 'skills', 'dsh-ppt', 'scripts', 'deck-advanced.mjs'), 'export const marker = 1\n')
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'dsh-ppt', version: '9.9.9' }))
  try {
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('findEngineRoot 只认包名为 dsh-ppt 且入口存在的根', async () => {
  await withRoot(async root => {
    assert.equal(findEngineRoot([root]), root)
    const wrong = await mkdtemp(join(tmpdir(), 'dsd-wrong-'))
    await writeFile(join(wrong, 'package.json'), JSON.stringify({ name: 'other' }))
    assert.equal(findEngineRoot([wrong, root]), root)
    await rm(wrong, { recursive: true, force: true })
  })
})

test('probe 找不到根时返回 ok=false，build 抛 ENGINE_UNAVAILABLE', async () => {
  const engine = createEngine({ roots: ['C:/definitely-not-here'] })
  const status = await engine.probe()
  assert.equal(status.ok, false)
  await assert.rejects(() => engine.build({ outputDir: 'C:/tmp', deck: { title: 't', language: 'zh-CN', theme: 'default', slides: [] } }), error => error.code === 'ENGINE_UNAVAILABLE')
})

test('build 把工程目录作为 outputDir 并映射 files/quality', async () => {
  const calls = []
  const fake = {
    buildDeckAsync: async options => {
      calls.push(options)
      return { ok: true, deckId: 'dk-1', revision: 2, slideCount: 3, files: { html: 'a.html', pptx: 'a.pptx', json: 'a.json' }, quality: { ok: false, errorCount: 1, warningCount: 0 } }
    },
    readDeckProject: () => ({ manifest: {} }), editDeck: async () => ({}), undoDeck: async () => ({}),
    renderDeck: async () => ({}), checkDeck: () => ({}),
  }
  const engine = createEngine({ moduleOverride: fake })
  const deck = { title: '复盘', language: 'zh-CN', theme: 'default', aspect: '16:9', slides: [{ id: 's1', layout: 'content', title: '一' }] }
  const result = await engine.build({ outputDir: 'D:/project/exports', deck })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].outputDir, 'D:/project/exports')
  assert.equal(calls[0].cwd, 'D:/project/exports')
  assert.equal(calls[0].title, '复盘')
  assert.equal(calls[0].theme, 'swiss', '内部 default 主题要落到引擎 swiss')
  assert.equal(calls[0].slides[0].layout, 'bullets', '内部 content 版式要落到引擎 bullets')
  assert.equal(result.deckId, 'dk-1')
  assert.equal(result.files.pptx, 'a.pptx')
  assert.deepEqual(result.quality, { ok: false, errorCount: 1, warningCount: 0 })
})

test('能力表逐函数判定，缺失 renderDeck 时标 false', async () => {
  const engine = createEngine({ moduleOverride: { buildDeckAsync: async () => ({}), readDeckProject: () => ({}), editDeck: async () => ({}), undoDeck: async () => ({}), checkDeck: () => ({}) } })
  const status = await engine.probe()
  assert.equal(status.ok, true)
  assert.equal(status.capabilities.renderDeck, false)
  assert.equal(status.capabilities.buildDeckAsync, true)
})
