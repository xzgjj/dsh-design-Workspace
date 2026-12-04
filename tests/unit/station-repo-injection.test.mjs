/**
 * 仓储接口注入单测（P32-S3）。
 *
 * 服务只依赖 `ProjectRepo` 的五个动作：注入替身后不需要真磁盘目录，
 * 也能验证"读→写→提交"的调用顺序与参数。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { StationService, emptyPayload } from '../../lib/host/index.js'

test('StationService 走注入仓储：读工程、写产物、按 baseRevision 提交', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-repo-inject-'))
  try {
    const project = {
      meta: { id: 'des-abcdef', kind: 'page', title: '注入', revision: 3 },
      deck: { slides: [] },
      payload: emptyPayload('page', '注入'),
    }
    const commits = []
    const repo = {
      create: async () => project,
      read: async () => project,
      directory: () => dir,
      replacePayload: async (_dataDir, id, baseRevision, payload) => {
        commits.push({ id, baseRevision, payload })
        return { revision: baseRevision + 1 }
      },
      applyOps: async () => ({ revision: 3 }),
    }

    const service = new StationService(dir, undefined, undefined, undefined, repo)
    const result = await service.writePage(project.meta.id, '<h1>注入</h1>')

    assert.equal(result.revision, 4)
    assert.equal(commits.length, 1)
    assert.equal(commits[0].id, project.meta.id)
    assert.equal(commits[0].baseRevision, 3)
    assert.equal(commits[0].payload.kind, 'page')
    assert.equal(await readFile(join(dir, 'exports', 'page.html'), 'utf8'), '<h1>注入</h1>')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
