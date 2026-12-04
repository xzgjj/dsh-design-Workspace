/**
 * 派生产物写入与回滚单测（P32-S1）。
 *
 * 关键约束只有一条：产物与 revision 必须同向。提交失败时，产物要回到写入前的内容，
 * 不能留下"页面已换、版本没涨"的半状态。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { readTextIfExists, writeDerived } from '../../lib/host/index.js'

async function withDir(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-derived-'))
  try {
    return await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('提交成功：新内容落盘，commit 的返回值原样透出', async () => {
  await withDir(async dir => {
    const path = join(dir, 'page.html')
    await writeFile(path, 'old', 'utf8')

    const saved = await writeDerived(path, 'new', async () => ({ revision: 7 }))

    assert.deepEqual(saved, { revision: 7 })
    assert.equal(await readFile(path, 'utf8'), 'new')
  })
})

test('提交失败：产物回滚到写入前内容，错误原样抛出', async () => {
  await withDir(async dir => {
    const path = join(dir, 'page.html')
    await writeFile(path, 'old', 'utf8')
    const conflict = new Error('REVISION_CONFLICT:3')

    await assert.rejects(writeDerived(path, 'new', async () => { throw conflict }), /REVISION_CONFLICT/)
    assert.equal(await readFile(path, 'utf8'), 'old')
  })
})

test('原来没有产物：提交失败后不留空文件', async () => {
  await withDir(async dir => {
    const path = join(dir, 'cards.html')

    await assert.rejects(writeDerived(path, '<html>', async () => { throw new Error('boom') }), /boom/)
    assert.equal(await readTextIfExists(path), null)
  })
})

test('读取错误区分"不存在"与其它错误：目录当文件读必须照抛', async () => {
  await withDir(async dir => {
    assert.equal(await readTextIfExists(join(dir, 'missing.html')), null)

    const asDir = join(dir, 'dir')
    await mkdir(asDir)
    await assert.rejects(readTextIfExists(asDir), /EISDIR|EPERM|EACCES/)
  })
})
