/**
 * 会话与工作区客户端（首页右侧面板用）。
 *
 * 只走本插件的转发网关 `/des-design/api/rea/chat/*`，不直连 vendor 路由；
 * 归一逻辑与 `chat-client.ts` 同一套：宿主字段缺失时降级，不让面板白屏。
 *
 * 端点与宿主内置 REA 路由的会话/工作区接口一一对应：
 * 读历史 / 新建 / 改名置顶归档 / 删除 / 工作区增删改 / 搜索 / 系统选目录。
 */

import type { FetchLike } from '../types.js'
import { normalizeDialogue, type TurnView } from '../../shared/chat-view.js'
import type { SessionSummary } from './session-model.js'
import { API_PREFIX, REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

/** 会话摘要（带宿主导出的展示名）。 */
export interface SessionRow extends SessionSummary {
  workspaceName: string
}

/** 一次完整快照：当前会话 + 清单 + 工作区。 */
export interface SessionHistory {
  conversationId: string
  title: string
  workspace: string
  workspaces: string[]
  turns: TurnView[]
  /** 工作区面板直接消费的会话清单。 */
  sessions: SessionRow[]
}

/** 全文搜索命中。 */
export interface SessionSearchHit {
  conversationId: string
  title: string
  workspaceName: string
  role: 'user' | 'assistant'
  snippet: string
  at: number
}

/** 会话元数据补丁；只允许宿主支持的三个字段。 */
export interface SessionPatch {
  title?: string
  pinned?: boolean
  archived?: boolean
}

/** 会话客户端。 */
export interface SessionsClient {
  /** 读当前会话；给 id 时切到该会话。 */
  history(id?: string): Promise<SessionHistory>
  /** 新建会话；`workspace` 为空表示当前分组。 */
  create(workspace?: string): Promise<SessionHistory>
  /** 改标题/置顶/归档。 */
  patch(id: string, patch: SessionPatch): Promise<SessionHistory>
  /** 删除会话（宿主会同时释放 warm agent）。 */
  remove(id: string): Promise<SessionHistory>
  /** 把一个目录加进工作区列表。 */
  addWorkspace(path: string): Promise<SessionHistory>
  renameWorkspace(path: string, name: string): Promise<SessionHistory>
  removeWorkspace(path: string): Promise<SessionHistory>
  search(query: string): Promise<SessionSearchHit[]>
  /** 调系统"选文件夹"；用户取消返回 null。 */
  pickFolder(defaultPath?: string): Promise<string | null>
  /** 取该工位专属工作区目录；宿主不存在时创建。 */
  stationWorkspace(kind: 'ppt' | 'page' | 'card' | 'text'): Promise<string>
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function rows(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

/** 会话请求超时：读历史可能因宿主串行队列卡住，不能让面板一直转圈。 */
const REQUEST_TIMEOUT_MS = 20000

async function call(fetchImpl: FetchLike, path: string, init?: { method?: string; body?: unknown; timeoutMs?: number }): Promise<unknown> {
  const controller = init?.timeoutMs === undefined ? null : new AbortController()
  const timer = controller === null ? null : setTimeout(() => controller.abort(), init?.timeoutMs)
  try {
    const response = await fetchImpl(`${PREFIX}${path}`, {
      cache: 'no-store',
      ...(controller === null ? {} : { signal: controller.signal }),
      ...(init?.method === undefined ? {} : { method: init.method }),
      ...(init?.body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }),
    })
    const payload = (await response.json().catch(() => null)) as { ok?: boolean; data?: unknown; error?: { message?: string } } | null
    if (!response.ok || payload?.ok !== true) {
      throw new Error(payload?.error?.message ?? `会话请求失败 (${response.status})`)
    }
    return payload.data
  } catch (reason) {
    if (controller?.signal.aborted === true) throw new Error('会话请求超时')
    throw reason
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** 宿主会话摘要 → 面板行；缺 id 的行直接丢弃。 */
function normalizeSession(value: unknown): SessionRow | null {
  const item = record(value)
  const id = str(item.id)
  if (id === '') return null
  return {
    id,
    title: str(item.title, '新对话'),
    workspace: str(item.workspace),
    workspaceName: str(item.workspaceName),
    turnCount: num(item.turnCount),
    pinned: item.pinned === true,
    archived: item.archived === true,
    updatedAt: num(item.updatedAt),
  }
}

/** `GET /chat/history` 响应 → 快照；会话清单单独归一，坏行跳过。 */
function normalizeHistory(value: unknown): SessionHistory {
  const data = record(value)
  const dialogue = normalizeDialogue(data)
  return {
    conversationId: dialogue.conversationId,
    title: dialogue.title,
    workspace: str(data.workspace),
    workspaces: rows(data.workspaces).map(item => str(item)).filter(item => item !== ''),
    turns: dialogue.turns,
    sessions: sessionsOf(value),
  }
}

/** 从同一份 history 响应里取会话清单（调用方已经解析过 data）。 */
export function sessionsOf(value: unknown): SessionRow[] {
  const data = record(value)
  return rows(data.conversations).map(item => normalizeSession(item)).filter((item): item is SessionRow => item !== null)
}

/** 搜索命中归一；坏行跳过。 */
function normalizeHit(value: unknown): SessionSearchHit | null {
  const item = record(value)
  const conversationId = str(item.conversationId)
  if (conversationId === '') return null
  return {
    conversationId,
    title: str(item.title, '会话'),
    workspaceName: str(item.workspaceName, '未分组'),
    role: item.role === 'assistant' ? 'assistant' : 'user',
    snippet: str(item.snippet),
    at: num(item.at),
  }
}

/**
 * 创建会话客户端。
 *
 * @param deps.fetchImpl - 宿主或测试注入的 fetch。
 */
export function createSessionsClient(deps: { fetchImpl: FetchLike }): SessionsClient {
  const history = async (id?: string): Promise<SessionHistory> => {
    const query = id === undefined || id === '' ? '' : `?conversation=${encodeURIComponent(id)}`
    const data = await call(deps.fetchImpl, `/chat/history${query}`, { timeoutMs: REQUEST_TIMEOUT_MS })
    return normalizeHistory(data)
  }
  const mutate = async (path: string, method: string, body?: unknown): Promise<SessionHistory> => {
    const data = await call(deps.fetchImpl, path, { method, timeoutMs: REQUEST_TIMEOUT_MS, ...(body === undefined ? {} : { body }) })
    return normalizeHistory(data)
  }
  return {
    history,
    create: workspace => mutate('/chat/history', 'POST', workspace === undefined ? {} : { workspace }),
    patch: (id, patch) => mutate('/chat/conversation', 'PATCH', { id, ...patch }),
    remove: id => mutate(`/chat/conversation?id=${encodeURIComponent(id)}`, 'DELETE'),
    addWorkspace: path => mutate('/chat/workspace', 'POST', { path }),
    renameWorkspace: (path, name) => mutate('/chat/workspace', 'PATCH', { path, name }),
    removeWorkspace: path => mutate(`/chat/workspace?path=${encodeURIComponent(path)}`, 'DELETE'),
    async search(query) {
      const response = await call(deps.fetchImpl, `/chat/search?q=${encodeURIComponent(query)}`, { timeoutMs: REQUEST_TIMEOUT_MS })
      return rows(response).map(item => normalizeHit(item)).filter((item): item is SessionSearchHit => item !== null)
    },
    async pickFolder(defaultPath) {
      const data = await call(deps.fetchImpl, '/folder/pick', { method: 'POST', ...(defaultPath === undefined || defaultPath === '' ? {} : { body: { defaultPath } }) })
      const path = record(data).path
      return typeof path === 'string' && path !== '' ? path : null
    },
    async stationWorkspace(kind) {
      const response = await deps.fetchImpl(`${API_PREFIX}/station-workspace/${kind}`, { cache: 'no-store' })
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; data?: unknown; error?: { message?: string } } | null
      if (!response.ok || payload?.ok !== true) throw new Error(payload?.error?.message ?? `工位工作区读取失败 (${response.status})`)
      const path = record(payload.data).path
      if (typeof path !== 'string' || path === '') throw new Error('工位工作区返回空路径')
      return path
    },
  }
}
