/**
 * 建稿作业：目录编排、帧注入、失败出口。
 *
 * 用假引擎（只实现 `build`）验证"我们怎么调"：真实 dsh-ppt 的排版不在单测里跑，
 * 避免测试依赖用户 profile。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { runDeckJob } from '../../lib/host/index.js'

/** 假引擎：把三件套写进 outputDir，返回与真实适配层同形的结果。 */
function fakeEngine(overrides = {}) {
  return {
    async build({ outputDir, deck }) {
      await mkdir(outputDir, { recursive: true })
      const html = join(outputDir, 'deck.html')
      const pptx = join(outputDir, 'deck.pptx')
      const json = join(outputDir, 'deck.json')
      await writeFile(html, '<html><body><main></main></body></html>')
      await writeFile(pptx, 'pptx-bytes')
      await writeFile(json, JSON.stringify({ revision: 3, slides: deck.slides.length }))
      return {
        ok: true,
        deckId: 'from-engine',
        revision: 3,
        slideCount: deck.slides.length,
        files: { html, pptx, json },
        quality: { ok: true, errorCount: 0, warningCount: 0 },
        ...overrides,
      }
    },
  }
}

async function withRoot(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsd-job-'))
  try {
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('建稿：一稿一目录，返回帧 HTML 且已注入桥', async () => {
  await withRoot(async root => {
    const result = await runDeckJob(fakeEngine(), {
      root,
      deckId: 'deck-a',
      plan: { title: '季度复盘', slides: [{ layout: 'cover', title: '封面' }, { title: '结论' }] },
    })
    assert.equal(result.deckId, 'deck-a')
    assert.equal(result.revision, 3)
    assert.equal(result.slideCount, 2)
    assert.deepEqual((await readdir(join(root, 'deck-a'))).sort(), ['deck.html', 'deck.json', 'deck.pptx'])
    assert.match(result.frameHtml, /data-dsd-ppt-bridge/)
    assert.match(result.frameHtml, /data-deck-id="deck-a"/)
    assert.equal(result.deck.slides[0]?.layout, 'cover')
  })
})

test('非法 deckId 折成随机 id，不把路径拼进目录名', async () => {
  await withRoot(async root => {
    const result = await runDeckJob(fakeEngine(), { root, deckId: '../escape', plan: { slides: [{ title: '页' }] } })
    assert.match(result.deckId, /^deck-[0-9a-f]{12}$/)
    const dirs = await readdir(root)
    assert.equal(dirs.length, 1)
    assert.equal(dirs[0], result.deckId)
  })
})

test('计划没有可用页：抛 BAD_REQUEST，不建目录', async () => {
  await withRoot(async root => {
    await assert.rejects(() => runDeckJob(fakeEngine(), { root, plan: { title: '空', slides: [] } }), error => error.code === 'BAD_REQUEST')
    assert.deepEqual(await readdir(root), [])
  })
})

test('引擎 ok=false 转 RENDER_FAILED，不把半截产物交出去', async () => {
  await withRoot(async root => {
    await assert.rejects(() => runDeckJob(fakeEngine({ ok: false }), { root, plan: { slides: [{ title: '页' }] } }), error => error.code === 'RENDER_FAILED')
  })
})

test('引擎没给 HTML 路径：PROJECT_NOT_FOUND', async () => {
  await withRoot(async root => {
    await assert.rejects(
      () => runDeckJob(fakeEngine({ files: { html: '', pptx: '', json: '' } }), { root, plan: { slides: [{ title: '页' }] } }),
      error => error.code === 'PROJECT_NOT_FOUND',
    )
  })
})

test('归一提醒随结果返回：坏页丢弃但仍交可用稿', async () => {
  await withRoot(async root => {
    const result = await runDeckJob(fakeEngine(), { root, plan: { slides: [{ title: '好页' }, { layout: 'bullets' }] } })
    assert.equal(result.slideCount, 1)
    assert.equal(result.issues.length, 1)
    assert.match(result.issues[0]?.message, /title/)
  })
})
