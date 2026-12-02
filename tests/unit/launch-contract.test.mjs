/**
 * 启动契约回归：插件包内 patch 的 insert 行不得被删除。
 *
 * 启停只允许改 profile 层；包内 insert 行一旦丢失，profile 的 edit 行
 * 会变成死配置，插件无法再启用。此测试只读文件，不碰运行态。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
const patch = readFileSync(new URL('../../cordis.patch.yml', import.meta.url), 'utf8')

test('package.json 仍声明 bundle patch 与 web client 入口', () => {
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh?.client?.platform, 'web')
  assert.equal(pkg.dsh?.client?.immediately, true)
  assert.ok(pkg.files.includes('cordis.patch.yml'), '发布清单必须带 cordis.patch.yml')
})

test('cordis.patch.yml 保留 des-design 的 insert 行', () => {
  assert.match(patch, /^- insert:/m, '缺少 insert 行；不能靠 profile edit 行复活插件')
  const inserted = patch.split(/^- insert:/m)[1]
  assert.ok(inserted, 'insert 段为空')
  assert.match(inserted, /id:\s*des-design/m)
  assert.match(inserted, /name:\s*'des-design'/m)
  assert.doesNotMatch(patch, /disabled\s*:\s*true/m, '包内 patch 不应自带 disabled')
})

test('启停约束已写进 AGENTS.md', () => {
  const agents = readFileSync(new URL('../../AGENTS.md', import.meta.url), 'utf8')
  assert.match(agents, /启停只改 profile 层/)
  assert.match(agents, /绝不删除包内 `cordis\.patch\.yml` 的 `insert` 行/)
})
