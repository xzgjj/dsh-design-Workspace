/**
 * 导出目录解析：用户在导出对话框里给出的绝对路径。
 *
 * 只做三件事：确认它是绝对路径、不是 UNC/设备命名空间、能建成目录。
 * 不做"越界"判断——导出目录本来就是用户选定的任意位置；但也绝不静默回退，
 * 校验失败就抛 `BAD_REQUEST`，让对话框原样显示原因。
 */

import { mkdir } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'

import { DesDesignError } from '../errors.js'

/** UNC（`\\\\server\\share` / `//server/share`）与设备命名空间（`\\\\?\\`、`\\\\.\\`）。 */
const REMOTE_OR_DEVICE = /^(\\\\|\/\/)/u
/** Windows 盘符相对路径：`C:foo` 不是绝对路径，但 `isAbsolute` 会误判。 */
const DRIVE_RELATIVE = /^[a-zA-Z]:(?![\\/])/u

/**
 * 校验并规范化一个导出目录。
 *
 * @param value - 用户输入的目录。
 * @returns 规范化后的绝对路径。
 * @throws DesDesignError BAD_REQUEST 空串、相对路径、UNC、设备路径。
 */
export function assertExportDir(value: string): string {
  const trimmed = value.trim()
  if (trimmed === '' || trimmed.includes('\0')) throw new DesDesignError('BAD_REQUEST', '导出目录不能为空')
  if (REMOTE_OR_DEVICE.test(trimmed)) throw new DesDesignError('BAD_REQUEST', '导出目录不能是网络共享或设备路径')
  if (DRIVE_RELATIVE.test(trimmed)) throw new DesDesignError('BAD_REQUEST', '导出目录必须是绝对路径')
  if (!isAbsolute(trimmed)) throw new DesDesignError('BAD_REQUEST', '导出目录必须是绝对路径')
  return resolve(trimmed)
}

/**
 * 解析请求里的 `dest`：缺省/空串返回 null（走工程默认目录），否则建目录。
 *
 * @param dest - 请求体里的原始值。
 * @throws DesDesignError BAD_REQUEST 路径非法或目录创建失败。
 */
export async function prepareExportDir(dest: unknown): Promise<string | null> {
  if (dest === undefined || dest === null) return null
  if (typeof dest !== 'string') throw new DesDesignError('BAD_REQUEST', 'dest 必须是字符串')
  if (dest.trim() === '') return null
  const dir = assertExportDir(dest)
  try {
    await mkdir(dir, { recursive: true })
  } catch (error) {
    throw new DesDesignError('BAD_REQUEST', `无法创建导出目录：${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
  return dir
}
