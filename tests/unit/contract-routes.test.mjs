/**
 * 路由常量的契约测试（P31-B）。
 *
 * 目的有两个：
 * 1. 钉住 `apiPath` / `projectPagePath` 的拼接与编码形状（它们是全仓唯一允许长出 URL 的地方）；
 * 2. 钉住"客户端不再自己拼前缀"：`src/client` 里的代码行一旦重新出现
 *    `/des-design/api` 字面量，测试直接失败（注释里引用路径不算）。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const { API_PREFIX, REA_PREFIX, apiPath, projectPagePath } = await import('../../lib/api-paths.js')

test('apiPath：前缀只写一次，带不带前导斜杠形状一致', () => {
  assert.equal(API_PREFIX, '/des-design/api')
  assert.equal(REA_PREFIX, '/des-design/api/rea')
  assert.equal(apiPath(''), '/des-design/api')
  assert.equal(apiPath('/skills'), '/des-design/api/skills')
  assert.equal(apiPath('skills'), '/des-design/api/skills')
  assert.equal(apiPath('/canvas/drawai/root'), '/des-design/api/canvas/drawai/root')
})

test('projectPagePath：两段都编码，拼接形状与 host 路由一致', () => {
  assert.equal(projectPagePath('des-abc123', 'page.html'), '/des-design/api/projects/des-abc123/page/page.html')
  assert.equal(projectPagePath('a b', 'p q.html'), '/des-design/api/projects/a%20b/page/p%20q.html')
})

test('客户端代码不再自带 API 前缀（注释除外）', async () => {
  const files = []
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.name.endsWith('.ts')) files.push(full)
    }
  }
  await walk(join(ROOT, 'src/client'))

  const offenders = []
  for (const file of files) {
    const text = await readFile(file, 'utf8')
    text.split(/\r?\n/).forEach((line, index) => {
      const trimmed = line.trim()
      if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*')) return
      if (trimmed.includes('/des-design/api')) offenders.push(`${file.replace(ROOT, '')}:${index + 1}`)
    })
  }
  assert.deepEqual(offenders, [], `客户端不应硬编码 API 前缀，改用 shared/contract.js 的 apiPath/API_PREFIX：\n${offenders.join('\n')}`)
})
