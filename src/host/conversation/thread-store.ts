/**
 * 对话线程仓储：唯一碰 `<dataDir>/threads/<threadId>/` 的地方。
 *
 * 结构（`SPEC-P2-对话壳复用.md` §6）：
 *   thread.json  标题、创建/更新时间
 *   turns.jsonl  每轮一问一答 + 过程 + 统计 + 计划
 *
 * 线程与工程分离：这里只存对话，不创建工程；工程由用户点「开始生成」后另建。
 */

import { randomUUID } from 'node:crypto'
import { CHAT_CONTRACT_VERSION } from '../../shared/chat-contract.js'
import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { ChatHistory, ChatMessage, ChatTurn } from '../../shared/chat-contract.js'
import { appendJsonLine, readJsonFile, readJsonLines, writeJsonAtomic } from '../storage/atomic.js'
import { LOCKS } from '../storage/lock.js'
import { resolveInside } from '../storage/paths.js'

const THREAD_ID = /^thr-[0-9a-f]{8,32}$/
const MAX_MESSAGES = 200

interface ThreadFile {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  contractVersion?: number
}

export interface ThreadView extends ThreadFile {
  created: boolean
}

/** 生成线程 id；只允许小写十六进制，防止路径穿越。 */
export function newThreadId(): string {
  return `thr-${randomUUID().replace(/-/g, '').slice(0, 12)}`
}

/** 校验线程 id；非法一律抛 `BAD_REQUEST` 语义，由路由层翻译。 */
function assertThreadId(value: string): string {
  if (!THREAD_ID.test(value)) throw new Error('BAD_REQUEST:threadId 不合法')
  return value
}

function dirOf(dataDir: string, threadId: string): string {
  return resolveInside(join(dataDir, 'threads'), assertThreadId(threadId))
}

function pathOf(dataDir: string, threadId: string, name: string): string {
  return resolveInside(dirOf(dataDir, threadId), name)
}

/**
 * 取线程；不存在就按给定标题新建。
 *
 * @param dataDir - 数据根。
 * @param threadId - 已有线程 id；缺省时新建。
 * @param titleSeed - 首条消息，用于生成标题。
 */
export async function ensureThread(dataDir: string, threadId: string | undefined, titleSeed: string): Promise<ThreadView> {
  const id = threadId === undefined ? newThreadId() : assertThreadId(threadId)
  const dir = dirOf(dataDir, id)
  const file = pathOf(dataDir, id, 'thread.json')
  const existing = await readJsonFile<ThreadFile | null>(file, null)
  if (existing !== null && typeof existing.id === 'string') {
    return { ...existing, created: false }
  }
  if (existsSync(dir)) {
    // 目录存在但没有主文件：上一轮创建在写盘前中断，清掉重来，避免半截线程。
    await rm(dir, { recursive: true, force: true })
  }
  const now = Date.now()
  const title = titleSeed.trim().slice(0, 30) || '新对话'
  const value: ThreadFile = { id, title, createdAt: now, updatedAt: now, contractVersion: CHAT_CONTRACT_VERSION }
  await mkdir(dir, { recursive: true })
  await writeJsonAtomic(file, value)
  return { ...value, created: true }
}

/** 追加一轮；`turn.threadId` 必须与线程一致。 */
export async function appendTurn(dataDir: string, turn: ChatTurn): Promise<void> {
  await LOCKS.run(`thread:${turn.threadId}`, async () => {
    const file = pathOf(dataDir, turn.threadId, 'turns.jsonl')
    await appendJsonLine(file, turn)
    const threadFile = pathOf(dataDir, turn.threadId, 'thread.json')
    const thread = await readJsonFile<ThreadFile | null>(threadFile, null)
    if (thread !== null) await writeJsonAtomic(threadFile, { ...thread, updatedAt: Date.now() })
  })
}

/** 读最近若干轮；`limit` 上限 100。 */
async function readTurns(dataDir: string, threadId: string, limit = 50): Promise<ChatTurn[]> {
  const { rows } = await readJsonLines<ChatTurn>(pathOf(dataDir, threadId, 'turns.jsonl'))
  return rows.filter(row => typeof row?.id === 'string' && Array.isArray(row.activity)).slice(-Math.min(Math.max(limit, 1), 100))
}

/**
 * 刷新恢复：线程标题 + 消息流 + 轮次。
 *
 * @param dataDir - 数据根。
 * @param threadId - 线程 id。
 */
export async function readHistory(dataDir: string, threadId: string, limit = 50): Promise<ChatHistory> {
  const thread = await readJsonFile<ThreadFile | null>(pathOf(dataDir, threadId, 'thread.json'), null)
  if (thread === null) throw new Error(`NOT_FOUND:对话不存在`)
  const turns = await readTurns(dataDir, threadId, limit)
  const messages: ChatMessage[] = []
  for (const turn of turns) {
    messages.push({ id: `${turn.id}-u`, role: 'user', text: turn.prompt, at: turn.createdAt })
    messages.push({ id: `${turn.id}-a`, role: 'assistant', text: turn.reply, at: turn.createdAt, turnId: turn.id })
  }
  return {
    threadId,
    title: thread.title,
    messages: messages.slice(-MAX_MESSAGES),
    turns,
    nextCursor: null,
  }
}
