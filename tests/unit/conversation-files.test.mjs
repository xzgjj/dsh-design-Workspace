/**
 * 文件客户端单测（`src/client/conversation/files.ts`）。
 *
 * 锁住形状归一：桌面在前、盘符在后；目录条目缺 name/path 直接被丢掉；
 * 导入失败时取宿主错误消息，拿不到才退回状态码。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { MAX_DROP_FILE_BYTES, createFilesClient } from '../../lib/conversation-files.js'

function ok(data) {
  return async () => ({ ok: true, json: async () => ({ ok: true, data }) })
}

test('drives：桌面优先，缺路径的盘符被跳过', async () => {
  const client = createFilesClient({
    fetchImpl: ok({
      desktop: { name: '桌面', path: 'C:/Users/me/Desktop' },
      drives: [{ name: 'C:', path: 'C:/' }, { name: '坏盘', path: '' }],
    }),
  })
  const rows = await client.drives()
  assert.deepEqual(rows.map(row => row.kind), ['desktop', 'drive'])
  assert.equal(rows[0].path, 'C:/Users/me/Desktop')
  assert.equal(rows.length, 2)
})

test('list：目录条目按 name/path 过滤，size 缺失为 null', async () => {
  const client = createFilesClient({
    fetchImpl: ok({
      dir: 'C:/work', parent: 'C:/', truncated: true,
      entries: [
        { name: 'a.md', path: 'C:/work/a.md', isDirectory: false, sizeBytes: 12 },
        { name: '', path: 'C:/work/x' },
        { name: 'sub', path: 'C:/work/sub', isDirectory: true },
      ],
    }),
  })
  const view = await client.list('C:/work')
  assert.equal(view.dir, 'C:/work')
  assert.equal(view.parent, 'C:/')
  assert.equal(view.truncated, true)
  assert.deepEqual(view.entries.map(entry => entry.name), ['a.md', 'sub'])
  assert.equal(view.entries[0].sizeBytes, 12)
  assert.equal(view.entries[1].sizeBytes, null)
})

test('list：宿主错误状态抛错，不返回半截数据', async () => {
  const client = createFilesClient({ fetchImpl: async () => ({ ok: false, status: 403, json: async () => null }) })
  await assert.rejects(() => client.list('D:/secret'), /tree 403/)
})

test('importFile：POST base64，返回路径与字节数', async () => {
  let body = null
  const client = createFilesClient({
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body)
      return { ok: true, json: async () => ({ ok: true, data: { path: 'C:/tmp/a.md', name: 'a.md', bytes: 3 } }) }
    },
  })
  const file = await client.importFile('a.md', 'YWJj')
  assert.deepEqual(body, { name: 'a.md', data: 'YWJj' })
  assert.equal(file.path, 'C:/tmp/a.md')
  assert.equal(file.bytes, 3)
})

test('importFile：失败时优先宿主消息', async () => {
  const client = createFilesClient({
    fetchImpl: async () => ({ ok: false, status: 413, json: async () => ({ error: { message: '文件超过 64 MiB' } }) }),
  })
  await assert.rejects(() => client.importFile('big.bin', ''), /文件超过 64 MiB/)
})

test('拖放上限与宿主一致', () => {
  assert.equal(MAX_DROP_FILE_BYTES, 64 * 1024 * 1024)
})
