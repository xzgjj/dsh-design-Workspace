/**
 * 拖入文件落盘：写到 `<dataDir>/imports/<timestamp>-<name>`。
 *
 * 只接受 base64 JSON（P2 最小集）；单文件上限与 `BODY_LIMIT_BYTES` 一致。
 * 文件名必须清洗；路径经 `resolveInside` 守卫，不能借文件名跳出去。
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { ImportedFile } from '../../shared/chat-contract.js'
import { DesDesignError } from '../errors.js'
import { resolveInside, safeFileName } from '../storage/paths.js'

export const IMPORT_LIMIT_BYTES = 64 * 1024 * 1024

/**
 * 保存一个文件。
 *
 * @param dataDir - 数据根。
 * @param body - `{ name, base64 }`。
 * @throws DesDesignError BAD_REQUEST 名字/内容不合法，PAYLOAD_TOO_LARGE 超限。
 */
export async function importFile(dataDir: string, body: unknown): Promise<ImportedFile> {
  if (typeof body !== 'object' || body === null) throw new DesDesignError('BAD_REQUEST', '请求体必须是对象')
  const source = body as { name?: unknown; base64?: unknown }
  if (typeof source.name !== 'string' || source.name.trim() === '') throw new DesDesignError('BAD_REQUEST', '缺少文件名')
  if (typeof source.base64 !== 'string') throw new DesDesignError('BAD_REQUEST', '缺少 base64 内容')
  const name = safeFileName(source.name)
  const bytes = Buffer.from(source.base64, 'base64')
  if (bytes.byteLength === 0) throw new DesDesignError('BAD_REQUEST', '文件是空的')
  if (bytes.byteLength > IMPORT_LIMIT_BYTES) throw new DesDesignError('PAYLOAD_TOO_LARGE', '单个文件超过 64 MiB')

  const dir = resolveInside(dataDir, 'imports')
  await mkdir(dir, { recursive: true })
  const target = resolveInside(dir, `${Date.now()}-${name}`)
  await writeFile(target, bytes)
  return { name, path: target, bytes: bytes.byteLength }
}
