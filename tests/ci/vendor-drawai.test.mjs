/**
 * vendor 完整性测试（P19）。
 *
 * 目的只有一个：证明 `src/vendor/drawai` 里的源码逐字节等于上游，
 * 所有裁剪/改道/挂载都发生在 `scripts/vendor-drawai/build-canvas.mjs`，而不是悄悄改源码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { verifyManifest, listVendorFiles } from '../../scripts/vendor-drawai/manifest.mjs'

test('vendor 源码与 MANIFEST 哈希一致', () => {
  const problems = verifyManifest()
  assert.deepEqual(problems, [])
})

test('清单覆盖全部 vendor 文件，且没有漏登记', () => {
  const files = listVendorFiles()
  assert.ok(files.length >= 25, `vendor 文件数偏少：${String(files.length)}`)
  assert.ok(files.includes('client/client.js'))
  assert.ok(files.includes('host/canvas-format.js'))
})

test('白名单改动都不落在 vendor 文件里', async () => {
  const { readFile } = await import('node:fs/promises')
  const manifest = JSON.parse(await readFile('src/vendor/drawai/MANIFEST.json', 'utf8'))
  assert.equal(manifest.upstream.plugin, 'dsh-drawai')
  assert.equal(manifest.upstream.version, '0.4.9')
  assert.equal(manifest.upstream.license, 'MIT')
  for (const entry of manifest.whitelist) {
    assert.equal(entry.touchesVendor, false, entry.id)
  }
})
