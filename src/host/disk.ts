/**
 * 磁盘余量探测（只读）。
 *
 * 状态接口不允许因为目录还没建而失败，所以这里把"读不到"降级成 `null`，
 * 由 UI 显示"未知"，而不是 500。
 */

import { statfs } from 'node:fs/promises'

/**
 * 读取目标路径所在卷的可用字节。
 *
 * @param target - 已存在或即将创建的绝对路径。
 * @returns 可用字节；路径不存在或平台不支持时返回 null。
 */
export async function readFreeBytes(target: string): Promise<number | null> {
  try {
    const stats = await statfs(target)
    return Number(stats.bsize) * Number(stats.bavail)
  } catch {
    // 目录尚未创建（首次运行）或平台不提供 statfs 时，"未知"是合法状态。
    return null
  }
}
