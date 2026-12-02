/**
 * 原子写与追加日志（SPEC-P1 R-01/R-02）。
 *
 * 主文件永远写 `*.tmp.<pid>` 再 `rename`；`ops.jsonl` 只允许追加。
 * rename 在同一分区内是原子操作，Windows 上覆盖前需先删除目标。
 */

import { appendFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * 写临时文件后原子改名。
 *
 * @param path - 目标绝对路径。
 * @param data - 文件内容。
 */
export async function writeFileAtomic(path: string, data: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const tmp = `${path}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 8)}`
  try {
    await writeFile(tmp, data, 'utf8')
    try {
      await rename(tmp, path)
    } catch {
      // Windows 上 rename 不覆盖已存在文件；删目标再改名，仍是整文件替换。
      await rm(path, { force: true })
      await rename(tmp, path)
    }
  } catch (error) {
    await rm(tmp, { force: true })
    throw error
  }
}

/** 原子写 JSON（两空格缩进，便于人工排查）。 */
export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await writeFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** 读 JSON；文件不存在或损坏时返回 fallback，不抛。 */
export async function readJsonFile<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return fallback
  }
}

/** 追加一行 JSON，调用方负责保证内容可序列化。 */
export async function appendJsonLine(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await appendFile(path, `${JSON.stringify(value)}\n`, 'utf8')
}

/** 逐行读 JSONL；坏行跳过并计数，避免一条脏数据毁掉整个工程。 */
export async function readJsonLines<T>(path: string): Promise<{ rows: T[]; badLines: number }> {
  let text = ''
  try {
    text = await readFile(path, 'utf8')
  } catch {
    return { rows: [], badLines: 0 }
  }
  const rows: T[] = []
  let badLines = 0
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    try {
      rows.push(JSON.parse(line) as T)
    } catch {
      badLines += 1
    }
  }
  return { rows, badLines }
}
