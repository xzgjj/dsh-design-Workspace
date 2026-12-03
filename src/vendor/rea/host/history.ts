/**
 * Durable conversation state for the workbench.
 *
 * The Host owns the transcripts: the page reloads them on mount, so a reload,
 * another tab, or the CLI all see the same conversations. Conversations are
 * grouped by workspace folder, and workspace display names can be renamed the
 * way DeepSeek Harness names a workspace.
 *
 * Storage is one JSON file replaced atomically (`.tmp` + rename) and every
 * mutation runs through a single queue, matching `dsh-media-desk`.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, copyFile, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

import type {
  ChatHistoryView,
  ConversationSearchHit,
  ConversationSummary,
  StoredTurn,
} from '../shared/contract.js'

/** Upper bound on turns retained per conversation; older turns drop first. */
export const MAX_TURNS = 200

/** Upper bound on conversations kept in the rail. */
export const MAX_CONVERSATIONS = 50

/** Folder used when a conversation has no workspace yet. */
export const UNGROUPED = '未分组'

/** Root that holds plugin state, honouring `DSH_HOME` like other DSH plugins. */
export function defaultDataDir(env: NodeJS.ProcessEnv = process.env): string {
  const home = env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'dsh-rea')
}

/** A turn without the fields the store assigns. */
export type TurnInput = Omit<StoredTurn, 'id' | 'at'>

/** One full-text match inside a conversation. */
export type { ConversationSearchHit }

interface ConversationRecord {
  id: string
  title: string
  workspace: string
  createdAt: number
  updatedAt: number
  pinned: boolean
  archived: boolean
  turns: StoredTurn[]
}

interface StateFileV3 {
  version: 3
  activeId: string
  conversations: ConversationRecord[]
  workspaceNames: Record<string, string>
  /** Explicit folders shown in the rail even before a conversation exists. */
  workspaces?: string[]
}

/** Result of appending one model turn. */
export interface AppendResult {
  conversationId: string
  turns: StoredTurn[]
  conversation: ConversationSummary
}

/** Fields the rail can change without touching transcript content. */
export interface ConversationPatch {
  title?: string
  pinned?: boolean
  archived?: boolean
}

const STATE_VERSION = 3

/** Single-writer conversation store backed by `<dataDir>/state.json`. */
export class ConversationStore {
  private readonly file: string
  private readonly dir: string
  private conversations: ConversationRecord[] = []
  private workspaceNames: Record<string, string> = {}
  private workspaces: string[] = []
  private activeId = ''
  private loaded = false
  private queue: Promise<unknown> = Promise.resolve()

  /**
   * @param dir - plugin data directory; created on first write.
   */
  constructor(dir: string = defaultDataDir()) {
    this.dir = dir
    this.file = join(dir, 'state.json')
  }

  /** Read the active (or requested) conversation plus the rail summaries. */
  read(conversationId?: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      return this.view(record)
    })
  }

  /** Create a conversation and make it active, reusing an untouched draft. */
  create(workspace: string = UNGROUPED): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const now = Date.now()
      const target = normalizeWorkspace(workspace) === '' ? UNGROUPED : normalizeWorkspace(workspace)
      const active = this.conversations.find(record => record.id === this.activeId)
      // A click on "New chat" while the active draft is still untouched must
      // move that draft, not mint another empty twin in the rail.
      if (active !== undefined && active.turns.length === 0 && active.title === '新对话') {
        active.workspace = target
        active.updatedAt = now
        this.prune()
        await this.persist()
        return this.view(active)
      }
      const record: ConversationRecord = {
        id: `c-${randomUUID()}`,
        title: '新对话',
        workspace: target,
        createdAt: now,
        updatedAt: now,
        pinned: false,
        archived: false,
        turns: [],
      }
      this.conversations.push(record)
      this.activeId = record.id
      this.prune()
      await this.persist()
      return this.view(record)
    })
  }

  /**
   * Add one workspace folder to the rail without creating a conversation.
   *
   * The path is stored verbatim (trimmed and bounded); it is not touched on
   * disk, so a folder may briefly be unavailable without losing the entry.
   *
   * @param path - absolute folder path.
   */
  addWorkspace(path: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const key = normalizeWorkspace(path)
      if (key !== '' && key !== UNGROUPED && !this.workspaces.includes(key)) {
        this.workspaces.push(key)
      }
      await this.persist()
      return this.view(this.pick())
    })
  }

  /**
   * Append turns and return the stored rows.
   *
   * @param inputs - user/assistant turns produced by one model call.
   * @param conversationId - target conversation; defaults to the active one.
   */
  append(inputs: TurnInput[], conversationId?: string): Promise<AppendResult> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      const at = Date.now()
      const stored = inputs.map(input => ({ ...input, id: `t-${randomUUID()}`, at }))
      record.turns = [...record.turns, ...stored].slice(-MAX_TURNS)
      record.updatedAt = at
      record.title = this.titleFor(record)
      if (record.workspace === UNGROUPED) {
        const workspace = workspaceOf(inputs)
        if (workspace !== undefined) record.workspace = workspace
      }
      this.activeId = record.id
      this.prune()
      await this.persist()
      return { conversationId: record.id, turns: stored, conversation: this.summary(record) }
    })
  }

  /** Drop the turns of one conversation (active by default). */
  clear(conversationId?: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const record = this.pick(conversationId)
      record.turns = []
      record.title = '新对话'
      record.updatedAt = Date.now()
      this.activeId = record.id
      await this.persist()
      return this.view(record)
    })
  }

  /**
   * Rename, pin or archive one conversation.
   *
   * @param id - conversation id; missing ids are a no-op read of the active thread.
   * @param patch - at least one field to update.
   */
  update(id: string, patch: ConversationPatch): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const record = this.find(id) ?? this.pick()
      if (patch.title !== undefined) {
        const title = patch.title.replace(/\s+/g, ' ').trim().slice(0, 80)
        if (title !== '') record.title = title
      }
      if (patch.pinned !== undefined) record.pinned = patch.pinned
      if (patch.archived !== undefined) record.archived = patch.archived
      record.updatedAt = Date.now()
      this.activeId = record.id
      await this.persist()
      return this.view(record)
    })
  }

  /** Permanently remove one conversation and make a neighbour active. */
  remove(id: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const index = this.conversations.findIndex(record => record.id === id)
      if (index >= 0) this.conversations.splice(index, 1)
      if (this.activeId === id) this.activeId = ''
      await this.persist()
      return this.view(this.pick())
    })
  }

  /**
   * Rename a workspace's display name.
   *
   * @param path - folder path used as the grouping key.
   * @param name - non-empty display name.
   */
  renameWorkspace(path: string, name: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const key = path.trim()
      const title = name.replace(/\s+/g, ' ').trim().slice(0, 80)
      if (key !== '' && title !== '') {
        this.workspaceNames[key] = title
      }
      await this.persist()
      return this.view(this.pick())
    })
  }

  /**
   * Remove a workspace from the rail together with its conversations.
   *
   * This is a logical delete: the folder on disk is never touched.
   */
  removeWorkspace(path: string): Promise<ChatHistoryView> {
    return this.serialize(async () => {
      await this.load()
      const key = path.trim()
      const removed = new Set(
        this.conversations.filter(record => record.workspace === key).map(record => record.id),
      )
      this.conversations = this.conversations.filter(record => !removed.has(record.id))
      this.workspaces = this.workspaces.filter(workspace => workspace !== key)
      delete this.workspaceNames[key]
      if (removed.has(this.activeId)) this.activeId = ''
      await this.persist()
      return this.view(this.pick())
    })
  }

  /** Full-text search over titles and turns, newest conversation first. */
  search(query: string): Promise<ConversationSearchHit[]> {
    return this.serialize(async () => {
      await this.load()
      const needle = query.trim().toLowerCase()
      if (needle === '') return []
      const hits: ConversationSearchHit[] = []
      const ordered = [...this.conversations].sort((left, right) => right.updatedAt - left.updatedAt)
      for (const record of ordered) {
        const summary = this.summary(record)
        const title = summary.title.toLowerCase()
        if (title.includes(needle)) {
          hits.push({
            conversationId: summary.id,
            title: summary.title,
            workspaceName: summary.workspaceName,
            role: 'assistant',
            snippet: summary.title,
            at: summary.updatedAt,
          })
        }
        for (const turn of record.turns) {
          const index = turn.text.toLowerCase().indexOf(needle)
          if (index < 0) continue
          const start = Math.max(0, index - 24)
          hits.push({
            conversationId: summary.id,
            title: summary.title,
            workspaceName: summary.workspaceName,
            role: turn.role,
            snippet: turn.text.slice(start, start + 120),
            at: turn.at,
          })
          if (hits.length >= 60) return hits
        }
      }
      return hits
    })
  }

  private find(id: string): ConversationRecord | undefined {
    const wanted = id.trim()
    if (wanted === '') return undefined
    return this.conversations.find(record => record.id === wanted)
  }

  private pick(conversationId?: string): ConversationRecord {
    const found = this.find(conversationId ?? '')
    if (found !== undefined) {
      this.activeId = found.id
      return found
    }
    const active = this.conversations.find(record => record.id === this.activeId)
    if (active !== undefined) return active
    const now = Date.now()
    const record: ConversationRecord = {
      id: `c-${randomUUID()}`,
      title: '新对话',
      workspace: UNGROUPED,
      createdAt: now,
      updatedAt: now,
      pinned: false,
      archived: false,
      turns: [],
    }
    this.conversations.push(record)
    this.activeId = record.id
    return record
  }

  private view(record: ConversationRecord): ChatHistoryView {
    return {
      conversationId: record.id,
      title: record.title,
      workspace: record.workspace,
      workspaceName: this.nameOf(record.workspace),
      workspaces: this.railWorkspaces(),
      turns: [...record.turns],
      updatedAt: record.updatedAt,
      pinned: record.pinned,
      archived: record.archived,
      conversations: this.summaries(),
    }
  }

  /** Explicit folders first, then folders inferred from conversations. */
  private railWorkspaces(): string[] {
    const seen = new Set<string>()
    for (const workspace of this.workspaces) {
      if (workspace !== '' && workspace !== UNGROUPED) seen.add(workspace)
    }
    for (const record of this.conversations) {
      if (record.workspace !== '' && record.workspace !== UNGROUPED) seen.add(record.workspace)
    }
    return [...seen]
  }

  private summaries(): ConversationSummary[] {
    return [...this.conversations]
      .sort((left, right) => {
        if (left.pinned !== right.pinned) return left.pinned ? -1 : 1
        return right.updatedAt - left.updatedAt
      })
      .map(record => this.summary(record))
  }

  private summary(record: ConversationRecord): ConversationSummary {
    return {
      id: record.id,
      title: record.title,
      workspace: record.workspace,
      workspaceName: this.nameOf(record.workspace),
      updatedAt: record.updatedAt,
      turnCount: record.turns.length,
      pinned: record.pinned,
      archived: record.archived,
    }
  }

  private nameOf(workspace: string): string {
    if (workspace === '' || workspace === UNGROUPED) return UNGROUPED
    return this.workspaceNames[workspace] ?? basename(workspace)
  }

  private titleFor(record: ConversationRecord): string {
    if (record.title !== '新对话') return record.title
    const first = record.turns.find(turn => turn.role === 'user')
    if (first === undefined) return record.title
    const title = first.text.replace(/\s+/g, ' ').trim().slice(0, 40)
    return title === '' ? record.title : title
  }

  private prune(): void {
    if (this.conversations.length <= MAX_CONVERSATIONS) return
    const keep = new Set(
      [...this.conversations]
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, MAX_CONVERSATIONS)
        .map(record => record.id),
    )
    keep.add(this.activeId)
    this.conversations = this.conversations.filter(record => keep.has(record.id))
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    try {
      const raw = await readFile(this.file, 'utf8')
      const parsed = JSON.parse(raw) as Partial<StateFileV3> & {
        turns?: unknown
        updatedAt?: unknown
        version?: number
      }
      if (Array.isArray(parsed.conversations)) {
        this.conversations = parsed.conversations
          .filter(isConversation)
          .map(record => ({
            ...record,
            workspace: record.workspace.trim().slice(0, 260) || UNGROUPED,
            pinned: record.pinned === true,
            archived: record.archived === true,
            turns: record.turns.filter(isTurn).slice(-MAX_TURNS),
          }))
          .slice(-MAX_CONVERSATIONS)
        this.workspaceNames = sanitizeNames(parsed.workspaceNames)
        this.workspaces = Array.isArray(parsed.workspaces)
          ? parsed.workspaces.flatMap(value => {
              if (typeof value !== 'string') return []
              const key = normalizeWorkspace(value)
              return key === '' || key === UNGROUPED ? [] : [key]
            })
          : []
        this.activeId = typeof parsed.activeId === 'string' ? parsed.activeId : ''
      } else if (Array.isArray(parsed.turns)) {
        // v1: one implicit transcript becomes the first conversation.
        const turns = parsed.turns.filter(isTurn).slice(-MAX_TURNS)
        const record: ConversationRecord = {
          id: `c-${randomUUID()}`,
          title: '历史对话',
          workspace: UNGROUPED,
          createdAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
          pinned: false,
          archived: false,
          turns,
        }
        this.conversations = [record]
        this.activeId = record.id
      }
    } catch {
      // Missing or unreadable state starts empty; keep a copy of the damaged
      // bytes before the next persist replaces the file, so recovery is possible.
      await this.quarantineCorrupt()
      this.conversations = []
      this.workspaceNames = {}
      this.workspaces = []
      this.activeId = ''
    }
    if (this.conversations.length === 0) this.pick()
  }

  private async persist(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const state: StateFileV3 = {
      version: STATE_VERSION,
      activeId: this.activeId,
      conversations: this.conversations,
      workspaceNames: this.workspaceNames,
      workspaces: this.workspaces,
    }
    const tmp = `${this.file}.${process.pid}.${randomUUID()}.tmp`
    let renamed = false
    try {
      await writeFile(tmp, JSON.stringify(state), 'utf8')
      await rename(tmp, this.file)
      renamed = true
    } finally {
      if (!renamed) await rm(tmp, { force: true }).catch(() => undefined)
    }
  }

  /** Preserve damaged bytes next to the state file; best effort, never throws. */
  private async quarantineCorrupt(): Promise<void> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    try {
      await copyFile(this.file, `${this.file}.corrupt-${stamp}.json`)
    } catch {
      // Missing file or a read-only directory: nothing to preserve or no room.
    }
  }
}

/** Bound and trim one workspace key without resolving it on disk. */
function normalizeWorkspace(path: string): string {
  const trimmed = path.trim().slice(0, 260)
  // Keep the separator on a drive root (`D:\`), otherwise `dirname`-style
  // consumers would turn it into the bare drive name `D:`.
  if (/^[A-Za-z]:\\$/.test(trimmed)) return trimmed
  return trimmed.replace(/[\\/]+$/, '')
}

function sanitizeNames(value: unknown): Record<string, string> {  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const names: Record<string, string> = {}
  for (const [key, name] of Object.entries(value)) {
    if (typeof name !== 'string') continue
    const title = name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (title !== '') names[key.trim().slice(0, 260)] = title
  }
  return names
}

/** Folder of the first `target` mentioned by a model plan. */
function workspaceOf(inputs: TurnInput[]): string | undefined {
  for (const input of inputs) {
    for (const op of input.ops ?? []) {
      const target = op.target?.replace(/\//g, '\\').trim()
      if (target === undefined || target === '') continue
      const folder = dirname(target)
      if (folder !== '' && folder !== target) return folder
    }
  }
  return undefined
}

function isConversation(value: unknown): value is ConversationRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    typeof record.workspace === 'string' &&
    typeof record.createdAt === 'number' &&
    typeof record.updatedAt === 'number' &&
    Array.isArray(record.turns)
  )
}

function isTurn(value: unknown): value is StoredTurn {
  if (typeof value !== 'object' || value === null) return false
  const turn = value as Record<string, unknown>
  return (
    typeof turn.id === 'string' &&
    (turn.role === 'user' || turn.role === 'assistant') &&
    typeof turn.text === 'string' &&
    typeof turn.at === 'number'
  )
}
