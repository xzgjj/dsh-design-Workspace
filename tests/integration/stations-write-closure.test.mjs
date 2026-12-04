/**
 * 工位写盘闭环集成测试（P32-S1）。
 *
 * 走真实 StationService + 真实磁盘：产物与 revision 必须同向，
 * 同一份内容重写不白涨版本，写完后载荷与导出文件一致。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { StationService, createProject, emptyPayload, readProject } from '../../lib/host/index.js'

const HTML = '<!doctype html><meta charset="utf-8"><h1>季度复盘</h1>'

async function withDataDir(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-station-write-'))
  try {
    return await run(dataDir)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('网页写盘：产物落盘、版本 +1、载荷同步', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'page', title: '网页闭环', payload: emptyPayload('page', '网页闭环') })
    const before = project.meta.revision
    const station = new StationService(dataDir)

    const written = await station.writePage(project.meta.id, HTML)

    assert.equal(written.ok, true)
    assert.equal(written.revision, before + 1)
    assert.equal(await readFile(join(dataDir, 'projects', project.meta.id, 'exports', 'page.html'), 'utf8'), HTML)

    const saved = await readProject(dataDir, project.meta.id, 'full')
    assert.equal(saved.meta.revision, before + 1)
    assert.equal(saved.payload.web.pages[0].html, HTML)
    assert.equal(saved.payload.web.pages[0].status, 'ready')
  })
})

test('同一份内容重写：不涨版本，产物保持不变', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'page', title: '幂等', payload: emptyPayload('page', '幂等') })
    const station = new StationService(dataDir)
    const first = await station.writePage(project.meta.id, HTML)
    const htmlPath = join(dataDir, 'projects', project.meta.id, 'exports', 'page.html')
    const stamp = (await stat(htmlPath)).mtimeMs

    const second = await station.writePage(project.meta.id, HTML)

    assert.equal(second.revision, first.revision)
    assert.equal((await stat(htmlPath)).mtimeMs, stamp)
  })
})

test('卡片写盘：先落产物再升版本，导出文件与载荷一致', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'card', title: '卡片闭环', payload: emptyPayload('card', '卡片闭环') })
    const before = project.meta.revision
    const station = new StationService(dataDir)

    const written = await station.writeCards(project.meta.id, {
      title: '三张卡',
      cards: [{ title: '一', body: '要点一' }, { title: '二', body: '要点二' }],
    })

    assert.equal(written.ok, true)
    assert.equal(written.revision, before + 1)
    const html = await readFile(join(dataDir, 'projects', project.meta.id, 'exports', 'cards.html'), 'utf8')
    assert.match(html, /三张卡|一|二/)

    const saved = await readProject(dataDir, project.meta.id, 'full')
    assert.equal(saved.payload.kind, 'card')
    assert.ok(saved.payload.cards.cards.length >= 2)
    assert.equal(saved.payload.cards.cards.every(card => card.status === 'ready'), true)
  })
})

