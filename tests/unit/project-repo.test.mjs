/**
 * 工程仓储单测：创建、批 op、409、撤销、崩溃恢复与历史。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  applyProjectOps, createProject, listHistory, readProject, recoverProject, restoreProject, undoProject,
} from '../../lib/host/index.js'

async function withDataDir(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-repo-'))
  try {
    await run(dataDir)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('创建工程：revision=1、封面一页、索引可读', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'ppt', title: '季度复盘' })
    assert.equal(project.meta.revision, 1)
    assert.equal(project.deck.slides.length, 1)
    assert.equal(project.meta.slideCount, 1)
  })
})

test('批 op 原子应用：成功递增、失败不改盘、落后 baseRevision 409', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'ppt', title: 'A' })
    const id = project.meta.id
    const result = await applyProjectOps(dataDir, id, 1, [
      { type: 'set-title', title: 'B' },
      { type: 'insert-slide', slide: { id: 's2', layout: 'bullets', title: '第二页' } },
    ])
    assert.equal(result.revision, 2)
    assert.deepEqual(result.affected, ['s2'])

    await assert.rejects(
      applyProjectOps(dataDir, id, 1, [{ type: 'set-title', title: 'C' }]),
      error => error.message.includes('REVISION_CONFLICT'),
    )
    await assert.rejects(
      applyProjectOps(dataDir, id, 2, [{ type: 'delete-slide', slideId: 'nope' }]),
      error => error.message.includes('OP_UNSUPPORTED'),
    )
    const history = await listHistory(dataDir, id)
    assert.equal(history[0]?.revision, 2)
  })
})

test('撤销上一批：生成新修订且不回退 revision', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'ppt', title: '原名' })
    const id = project.meta.id
    await applyProjectOps(dataDir, id, 1, [{ type: 'set-title', title: '改名' }])
    const undone = await undoProject(dataDir, id, 2)
    assert.equal(undone.revision, 3)
    const current = await readProject(dataDir, id, 'full')
    assert.equal(current.deck.title, '原名')
    assert.equal(current.meta.revision, 3)
  })
})

test('崩溃恢复：主文件落后日志时从快照重放', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'ppt', title: 'R1' })
    const id = project.meta.id
    await applyProjectOps(dataDir, id, 1, [{ type: 'set-title', title: 'R2' }])
    await applyProjectOps(dataDir, id, 2, [{ type: 'set-title', title: 'R3' }])
    const file = join(dataDir, 'projects', id, 'project.json')
    const raw = JSON.parse(await readFile(file, 'utf8'))
    raw.meta.revision = 1
    raw.deck.revision = 1
    raw.deck.title = 'R1'
    await writeFile(file, JSON.stringify(raw), 'utf8')
    const recovered = await recoverProject(dataDir, id)
    assert.equal(recovered, 2)
    const current = await readProject(dataDir, id, 'full')
    assert.equal(current.meta.revision, 3)
    assert.equal(current.deck.title, 'R3')
  })
})

test('恢复历史修订：目标缺失报 PROJECT_NOT_FOUND', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'ppt', title: 'X' })
    await assert.rejects(restoreProject(dataDir, project.meta.id, 9), error => error.message.includes('PROJECT_NOT_FOUND'))
  })
})

