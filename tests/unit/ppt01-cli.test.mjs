/**
 * ppt01 运维子命令（P27-7）：退出码与输出结构是脚本契约，逐一锁死。
 *
 * 0 成功 / 1 业务失败（检查不通过、工程不存在、引擎未接通）/ 2 用法错误。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const CLI = new URL('../../lib/cli.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

function run(args) {
  const result = spawnSync(process.execPath, [CLI, 'ppt01', ...args], { encoding: 'utf8' })
  return { code: result.status, out: result.stdout ?? '', err: result.stderr ?? '' }
}

test('ppt01 help：列出五个子命令，退出码 0', () => {
  const result = run(['help'])
  assert.equal(result.code, 0)
  for (const sub of ['frames', 'check', 'themes ls', 'themes add', 'themes rm']) {
    assert.ok(result.out.includes(sub), `帮助里要有 ${sub}`)
  }
})

test('themes ls / add / rm：一条链走通，退出码全 0', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-cli-'))
  try {
    const empty = run(['themes', 'ls', '--data-dir', dir])
    assert.equal(empty.code, 0)
    assert.equal(JSON.parse(empty.out).total, 0)

    const added = run(['themes', 'add', '--name', '品牌红', '--accent', '#C8102E', '--data-dir', dir])
    assert.equal(added.code, 0)
    const theme = JSON.parse(added.out)
    assert.match(theme.id, /^ws-/, '自定义风格 id 必须带 ws- 前缀')
    assert.equal(theme.accent, '#C8102E')

    const listed = run(['themes', 'ls', '--data-dir', dir])
    assert.equal(JSON.parse(listed.out).total, 1)

    const removed = run(['themes', 'rm', theme.id, '--data-dir', dir])
    assert.equal(removed.code, 0)
    assert.equal(JSON.parse(removed.out).deleted, true)

    assert.equal(JSON.parse(run(['themes', 'ls', '--data-dir', dir]).out).total, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('用法错误返回 2：缺工程 id、缺 --name、未知子命令', () => {
  assert.equal(run(['frames']).code, 2)
  assert.equal(run(['check']).code, 2)
  assert.equal(run(['themes', 'add']).code, 2)
  assert.equal(run(['themes', 'rm']).code, 2)
  assert.equal(run(['nope']).code, 2)
  assert.equal(run(['themes', 'nope']).code, 2)
})

test('业务失败返回 1：工程不存在时不假装成功', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-cli-'))
  try {
    const result = run(['check', 'des-notexist00', '--data-dir', dir])
    assert.equal(result.code, 1)
    assert.ok(result.err.includes('PROJECT_NOT_FOUND'), '错误要带机器可读原因')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
