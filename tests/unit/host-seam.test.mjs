/**
 * 宿主接缝单测（P12）：vendor 依赖只允许出现在两个文件里。
 *
 * 这条约束是"宿主 agent 持续更新"的防线：升级时改动范围可预测。
 * 用源码扫描而不是运行时探针，因为要防的是"新加了一个 import"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = fileURLToPath(new URL('../../src', import.meta.url))
const ALLOWED = new Set(['host/host-seam.ts', 'host/conversation/rea-mount.ts', 'host/conversation/directory.ts'])

async function list(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const name = `${prefix}${entry.name}`
    if (entry.isDirectory()) files.push(...(await list(join(dir, entry.name), `${name}/`)))
    else if (entry.name.endsWith('.ts')) files.push(name)
  }
  return files
}

test('src 下引用 vendor/rea 的文件只有接缝与挂载适配层', async () => {
  const offenders = []
  for (const file of await list(SRC)) {
    const text = await readFile(join(SRC, file), 'utf8')
    if (!text.includes('vendor/rea')) continue
    if (file.endsWith('.test.ts')) continue
    // vendor 自己的源码不算"引用 vendor"。
    if (file.startsWith('vendor/')) continue
    if (!ALLOWED.has(file)) offenders.push(file)
  }
  assert.deepEqual(offenders, [])
})

test('接缝只导出类型，不导出 vendor 的运行期函数', async () => {
  const text = await readFile(join(SRC, 'host', 'host-seam.ts'), 'utf8')
  const exports = [...text.matchAll(/export (?!type)\w+/g)].map(match => match[0])
  assert.deepEqual(exports, [])
})
