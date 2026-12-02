/**
 * 迁移单测：dsh-ppt 只读转存、原文件不变、二次运行跳过；歸藏库并入。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { listIndex, migrateSources, readProject } from '../../lib/host/index.js'

test('dsh-ppt 工程转存：页数保留、原文件字节不变、二次迁移跳过', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-mig-'))
  const dshHome = join(root, '.dsh')
  const dataDir = join(root, 'data')
  const deckPath = join(root, 'deck.json')
  const deck = { title: '旧复盘', theme: 'swiss', language: 'zh-CN', slides: [{ id: 's1', layout: 'cover', title: '封面' }, { id: 's2', layout: 'bullets', title: '要点' }] }
  await writeFile(deckPath, JSON.stringify(deck), 'utf8')
  await mkdir(join(dshHome, 'plugins', 'dsh-ppt'), { recursive: true })
  const line = JSON.stringify({ id: 'p1', path: deckPath, title: '旧复盘', slideCount: 2 }) + '\n'
  await writeFile(join(dshHome, 'plugins', 'dsh-ppt', 'projects.jsonl'), line, 'utf8')
  await mkdir(join(dshHome, 'guizang-design'), { recursive: true })
  await writeFile(join(dshHome, 'guizang-design', 'library.json'), JSON.stringify({ items: [{ id: 'w1', root: root, entry: 'deck.json', title: '作品', skill: 'page', theme: 'warm', column: '栏目' }] }), 'utf8')

  try {
    const before = await readFile(deckPath, 'utf8')
    const report = await migrateSources(dataDir, dshHome)
    assert.equal(report.success, 2)
    const list = await listIndex({ dataDir, limit: 10 })
    assert.equal(list.items.length, 1)
    const origin = list.items[0].id
    const project = await readProject(dataDir, origin, 'full')
    assert.equal(project.deck.slides.length, 2)
    assert.equal(await readFile(deckPath, 'utf8'), before)

    const second = await migrateSources(dataDir, dshHome)
    assert.equal(second.skipped, 1)
    assert.equal((await listIndex({ dataDir, limit: 10 })).items.length, 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
