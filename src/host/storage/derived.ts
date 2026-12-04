/**
 * 派生产物（derived artifact）的原子写入与失败回滚。
 *
 * 工程载荷是唯一事实来源，`exports/page.html`、`exports/cards.html` 只是由它派生的文件。
 * 二者必须同向更新：先写产物，提交失败就把产物回滚——否则会出现
 * "版本没涨但页面已经换了"或"版本涨了却没有产物"的半状态。
 */

import { readFile, rm } from 'node:fs/promises'

import { writeFileAtomic } from './atomic.js'

/** 读文本；不存在返回 null，其它错误照抛（EACCES 不能被当成"没有旧文件"）。 */
export async function readTextIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/**
 * 先写派生文件，再执行提交；提交失败时把文件恢复到写入前的内容。
 *
 * @param path - 派生文件绝对路径。
 * @param content - 新内容。
 * @param commit - 提交动作（升 revision、落载荷）；其错误原样抛出。
 * @throws 原样抛出 `commit` 的错误；回滚失败只记录，不覆盖原始错误。
 */
export async function writeDerived<T>(path: string, content: string, commit: () => Promise<T>): Promise<T> {
  const previous = await readTextIfExists(path)
  await writeFileAtomic(path, content)
  try {
    return await commit()
  } catch (error) {
    try {
      if (previous === null) await rm(path, { force: true })
      else await writeFileAtomic(path, previous)
    } catch (rollbackError) {
      // 回滚失败不该盖住原始错误：调用方要看到的是"提交为什么失败"，不是清理失败。
      console.error('[des-design] 派生文件回滚失败:', path, rollbackError)
    }
    throw error
  }
}
