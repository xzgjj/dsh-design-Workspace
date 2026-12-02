/**
 * CLI 集成：doctor / verify / list / gc / migrate 的真实进程与退出码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { createProject } from '../../lib/host/index.js'

const run = promisify(execFile)
const CLI = join(process.cwd(), 'lib', 'cli.js')

async function exec(args, dshHome) {
  try {
    const { stdout } = await run(process.execPath, [CLI, ...args], { env: { ...process.env, DSH_HOME: dshHome } })
    return { code: 0, body: JSON.parse(stdout) }
  } catch (error) {
    const stdout = String(error.stdout ?? '').trim()
    return { code: error.code, body: stdout === '' ? {} : JSON.parse(stdout) }
  }
}

test('CLI：doctor 可写且读到工程，verify/list 一致，gc 给报表', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-cli-'))
  const dataDir = join(root, 'data')
  const dshHome = join(root, '.dsh')
  try {
    await createProject({ dataDir, kind: 'ppt', title: 'CLI 工程' })
    const doctor = await exec(['doctor', dataDir], dshHome)
    assert.equal(doctor.code, 0)
    assert.equal(doctor.body.ok, true)
    assert.equal(doctor.body.projects, 1)

    const verify = await exec(['verify', dataDir], dshHome)
    assert.equal(verify.code, 0)
    assert.equal(verify.body.ok, true)

    const list = await exec(['list', dataDir], dshHome)
    assert.equal(list.code, 0)
    assert.equal(list.body.total, 1)

    const gc = await exec(['gc', dataDir], dshHome)
    assert.equal(gc.code, 0)
    assert.equal(typeof gc.body.bytesFreed, 'number')

    const migrate = await exec(['migrate', dataDir], dshHome)
    assert.equal(migrate.code, 0)
    assert.equal(migrate.body.failed, 0)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('CLI：未知命令退出码 2', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsd-cli-bad-'))
  try {
    const result = await exec(['nope'], root)
    assert.equal(result.code, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
