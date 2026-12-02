/**
 * 启动恢复：索引丢失时按工程目录重建，不触碰工程正文。
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ProjectService, recoverDataDir } from '../../lib/host/index.js'

async function tempDir() {
 return mkdtemp(join(tmpdir(), 'des-recover-'))
}

test('索引缺失时按 project.json 重建', async () => {
 const dataDir = await tempDir()
 try {
  const service = new ProjectService(dataDir)
  const created = await service.create({ kind: 'ppt', title: '恢复测试' })
  assert.equal(typeof created.meta.id, 'string')
  await unlink(join(dataDir, 'index.json'))
  const report = await recoverDataDir(dataDir)
  assert.equal(report.scanned, 1)
  assert.equal(report.indexed, 1)
  assert.equal(report.failed, 0)
  const page = await service.list({ limit: '10' })
  assert.equal(page.items.length, 1)
 } finally {
  await rm(dataDir, { recursive: true, force: true })
 }
})

test('空数据目录不解引用也不报错', async () => {
 const dataDir = await tempDir()
 try {
  const report = await recoverDataDir(dataDir)
  assert.deepEqual(report, { scanned: 0, indexed: 0, failed: 0 })
 } finally {
  await rm(dataDir, { recursive: true, force: true })
 }
})
