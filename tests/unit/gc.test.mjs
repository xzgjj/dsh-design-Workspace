/**
 * GC 单测：frames 按 24h 清、history 只留 20 份、只动自有目录。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { gcDataDir } from '../../lib/host/index.js'

test('过期 frames 被清、history 保留最近 20 份，报表给出字节', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-gc-'))
  const project = join(dataDir, 'projects', 'des-abc123')
  await mkdir(join(project, 'frames'), { recursive: true })
  await mkdir(join(project, '.history'), { recursive: true })
  for (let i = 0; i < 23; i += 1) {
    const path = join(project, '.history', `r${i}.json`)
    await writeFile(path, '{}', 'utf8')
    const time = new Date(2026, 0, 1, 0, 0, i)
    await utimes(path, time, time)
  }
  const old = join(project, 'frames', 'old.json')
  await writeFile(old, 'x'.repeat(100), 'utf8')
  await utimes(old, new Date(2020, 0, 1), new Date(2020, 0, 1))

  try {
    const report = await gcDataDir(dataDir)
    assert.equal(report.groups.frames, 1)
    assert.equal(report.groups.history, 3)
    assert.ok(report.bytesFreed >= 100)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})
