/**
 * 工程仓储的错误分类单测（P32-S1）。
 *
 * 只有"文件确实不存在"才是 PROJECT_NOT_FOUND；损坏的 JSON、权限问题
 * 必须报 INTERNAL，否则会把服务端故障伪装成 404，让用户以为工程丢了。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createProject, readProject } from '../../lib/host/index.js'

async function withDataDir(run) {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-repo-errors-'))
  try {
    return await run(dataDir)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
}

test('工程不存在 → PROJECT_NOT_FOUND', async () => {
  await withDataDir(async dataDir => {
    await assert.rejects(readProject(dataDir, 'des-000000'), /PROJECT_NOT_FOUND/)
  })
})

test('工程文件损坏 → INTERNAL，不再伪装 404', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'text', title: '坏档' })
    const file = join(dataDir, 'projects', project.meta.id, 'project.json')
    await writeFile(file, '{ not json', 'utf8')

    await assert.rejects(readProject(dataDir, project.meta.id), error => {
      assert.equal(error.code, 'INTERNAL')
      assert.equal(error.message.includes(dataDir), false)
      return true
    })
  })
})

test('schema 不符 → INTERNAL；原文件不被改写', async () => {
  await withDataDir(async dataDir => {
    const project = await createProject({ dataDir, kind: 'text', title: '旧档' })
    const file = join(dataDir, 'projects', project.meta.id, 'project.json')
    const raw = JSON.stringify({ schema: 0, meta: { revision: 1 } })
    await writeFile(file, raw, 'utf8')

    await assert.rejects(readProject(dataDir, project.meta.id), error => error.code === 'INTERNAL')
    assert.equal(await readFile(file, 'utf8'), raw)
  })
})
