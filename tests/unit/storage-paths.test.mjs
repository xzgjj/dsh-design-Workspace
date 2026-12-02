/**
 * 路径守卫单测：UNC、设备路径、`..`、绝对路径、软链越界与文件名清洗。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { ensureInside, isSafeRelativePath, projectPath, resolveInside, safeFileName } from '../../lib/host/index.js'

async function tempRoot() {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-path-'))
  await mkdir(join(dir, 'projects'), { recursive: true })
  return dir
}

test('相对路径：拒绝上跳、盘符、UNC、设备与空段', async () => {
  for (const bad of ['..', '../x', 'a/../../b', 'C:/x', '\\\\server\\share', '\\\\?\\C:\\x', 'a//b', '']) {
    assert.equal(isSafeRelativePath(bad), false, bad)
  }
  assert.equal(isSafeRelativePath('projects/des-abc123/a.json'), true)
  await rm(await tempRoot(), { recursive: true, force: true })
})

test('resolveInside：越界抛 BAD_REQUEST，正常路径落在根内', async () => {
  const root = await tempRoot()
  assert.equal(resolveInside(root, 'projects', 'des-abc123', 'project.json'), join(root, 'projects', 'des-abc123', 'project.json'))
  assert.throws(() => resolveInside(root, '..', 'secret.txt'), error => error.code === 'BAD_REQUEST')
  await rm(root, { recursive: true, force: true })
})

test('ensureInside：软链指向根外时拒绝', async () => {
  const root = await tempRoot()
  const outside = await mkdtemp(join(tmpdir(), 'dsd-out-'))
  try {
    await symlink(outside, join(root, 'link'), 'junction')
    assert.throws(() => ensureInside(root, join(root, 'link', 'x.txt')), error => error.code === 'BAD_REQUEST')
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('ensureInside：根内新文件允许，根外仍拒绝', async () => {
  const root = await tempRoot()
  try {
    assert.equal(ensureInside(root, join(root, 'projects', 'des-abc123', 'new.json')), join(root, 'projects', 'des-abc123', 'new.json'))
    assert.throws(() => ensureInside(root, join(root, '..', 'outside.json')), error => error.code === 'BAD_REQUEST')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('工程 id 只允许 des- 小写十六进制；文件名清洗保留可读部分', async () => {
  const root = await tempRoot()
  assert.match(projectPath(root, 'des-abc123'), /projects/ )
  assert.throws(() => projectPath(root, '../evil'), error => error.code === 'BAD_REQUEST')
  assert.match(safeFileName('a/b:c*?"<>|d.pptx'), /^a-b-c-[-\s]*d\.pptx$/)
  assert.equal(safeFileName('CON'), 'untitled')
  assert.ok(safeFileName('长'.repeat(200)).length <= 120)
  await rm(root, { recursive: true, force: true })
})
