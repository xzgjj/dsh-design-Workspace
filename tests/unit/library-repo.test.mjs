/**
 * 作品库单测：登记、移出、缺失标记与重新定位；UNC/设备路径拒绝。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { addLibraryItem, listLibrary, relinkLibraryItem } from '../../lib/host/index.js'

async function workspace(run) {
  const root = await mkdtemp(join(tmpdir(), 'dsd-lib-'))
  const dataDir = join(root, 'data')
  await mkdir(dataDir, { recursive: true })
  try {
    await run(root, dataDir)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('登记后 entry 存在则 missing=false，移走文件后变 true', async () => {
  await workspace(async (root, dataDir) => {
    const workRoot = join(root, 'work')
    await mkdir(workRoot, { recursive: true })
    await writeFile(join(workRoot, 'index.html'), '<html></html>', 'utf8')
    const added = await addLibraryItem(dataDir, { root: workRoot, entry: 'index.html', title: 'Q3', skill: 'page', theme: 'swiss' })
    const list = await listLibrary(dataDir)
    assert.equal(list[0]?.missing, false)
    assert.equal(list[0]?.skill, 'page')
    await rm(join(workRoot, 'index.html'))
    assert.equal((await listLibrary(dataDir))[0]?.missing, true)
    const relinked = await relinkLibraryItem(dataDir, added.id, workRoot, 'missing.html')
    assert.equal(relinked.missing, true)
  })
})

test('非法路径：UNC 与设备路径在登记时拒绝', async () => {
  await workspace(async (_root, dataDir) => {
    await assert.rejects(
      addLibraryItem(dataDir, { root: '\\\\server\\share', entry: 'a.html' }),
      error => error.message.includes('BAD_REQUEST'),
    )
    await assert.rejects(
      addLibraryItem(dataDir, { root: 'C:\\work', entry: '../secret.html' }),
      error => error.message.includes('BAD_REQUEST'),
    )
  })
})
