/**
 * 导出目录校验单测（P16）。
 *
 * 锁四条拒绝路径（相对、UNC、设备、盘符相对）与两条通过路径（绝对、留空），
 * 并用临时目录确认"不存在就创建"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { assertExportDir, prepareExportDir } from '../../lib/export-dest.js'

test('相对路径、UNC、设备路径、盘符相对一律拒绝', () => {
  for (const value of ['exports', '\\\\server\\share', '//server/share', '\\\\?\\C:\\x', '\\\\.\\COM1', 'C:foo']) {
    assert.throws(() => assertExportDir(value), /导出目录/, `应拒绝：${value}`)
  }
})

test('绝对路径规范化后返回', () => {
  const input = join(tmpdir(), 'des-design-export-check')
  assert.equal(assertExportDir(`  ${input}  `), resolve(input))
})

test('缺省、null、空串表示走工程默认目录', async () => {
  assert.equal(await prepareExportDir(undefined), null)
  assert.equal(await prepareExportDir(null), null)
  assert.equal(await prepareExportDir('   '), null)
  await assert.rejects(() => prepareExportDir(42), /dest 必须是字符串/)
})

test('目录不存在时创建，已存在时幂等', async () => {
  const root = await mkdtemp(join(tmpdir(), 'des-export-'))
  try {
    const target = join(root, 'a', 'b')
    assert.equal(await prepareExportDir(target), resolve(target))
    assert.equal((await stat(target)).isDirectory(), true)
    assert.equal(await prepareExportDir(target), resolve(target))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
