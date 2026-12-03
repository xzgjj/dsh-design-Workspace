/**
 * Durable conversation state for the workbench.
 *
 * The Host owns the transcripts: the page reloads them on mount, so a reload,
 * another tab, or the CLI all see the same conversations. Conversations are
 * grouped by workspace folder, and workspace display names can be renamed the
 * way DeepSeek Harness names a workspace.
 *
 * Storage is split in two so one turn does not rewrite the whole history:
 *
 * - `state.json` holds only metadata (active id, rail entries, workspace names);
 *   it is replaced atomically (`.tmp` + rename).
 * - `conversations/<id>.ndjson` holds one turn per line; appends use
 *   `appendFile` (O(new bytes)) and only compaction rewrites a conversation.
 *
 * Every mutation runs through a single queue, matching `dsh-media-desk`. The
 * in-memory transcript is bounded by both a per-conversation and a total
 * byte budget, so `JSON.stringify` can never approach V8's string ceiling and
 * a long-lived Host does not grow without limit.
 */

import { randomUUID } from 'node:crypto'
import { appendFile, copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

import {
  truncateText,
  type ChatHistoryView,
  type ConversationSearchHit,
  type ConversationSummary,
  type StoredTurn,
  type ToolTrace,
} from '../shared/contract.js'

/** Upper bound on turns retained per conversation; older turns drop first. */
export const MAX_TURNS = 200

/** Upper bound on conversations kept in the rail. */
export const MAX_CONVERSATIONS = 50

/** Folder used when a conversation has no workspace yet. */
export const UNGROUPED = '未分组'

/** Bounds applied when a persisted turn is read or appended. */
export interface HistoryLimits {
  maxTurns: number
  maxConversations: number
  /** UTF-16 code units kept from one turn's answer text. */
  maxTurnChars: number
  /** Rough serialized bytes kept per conversation. */
  maxConversationBytes: number
  /** Rough serialized bytes kept for the whole in-memory transcript set. */
  maxStateBytes: number
}

export const DEFAULT_LIMITS: HistoryLimits = {
  maxTurns: MAX_TURNS,
  maxConversations: MAX_CONVERSATIONS,
  maxTurnChars: 120_000,
  maxConversationBytes: 4 * 1024 * 1024,
  maxStateBytes: 32 * 1024 * 1024,
}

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

/** Metadata persisted in `state.json`; transcripts live in their own files. */
interface ConversationMeta {
  id: string
  title: string
  workspace: string
  createdAt: number
  updatedAt: number
  pinned: boolean
  archived: boolean
  turnCount: number
}

interface StateFileV4 {
  version: 4
  activeId: string
  conversations: ConversationMeta[]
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

/** Legacy embedded-transcript file (v1-v3); read once, then rewritten as v4. */
interface LegacyState {
  version?: number
  activeId?: unknown
  conversations?: unknown
  workspaceNames?: unknown
  workspaces?: unknown
  turns?: unknown
  updatedAt?: unknown
}

const STATE_VERSION = 4

/** Single-writer conversation store backed by `<dataDir>/state.json`. */
export class ConversationStore {
  private readonly file: string
  private readonly dir: string
  private readonly turnsDir: string
  private readonly limits: HistoryLimits
  private conversations: ConversationRecord[] = []
  private workspaceNames: Record<string, string> = {}
  private workspaces: string[] = []
  private activeId = ''
  private loaded = false
  private queue: Promise<unknown> = Promise.resolve()
  /** Turns appended since the last persist, per conversation. */
  private readonly pendingAppends = new Map<string, StoredTurn[]>()
  /** Conversations whose transcript file must be compacted. */
  private readonly rewrites = new Set<string>()
  /** Transcript files to delete on the next persist. */
  private readonly removals = new Set<string>()

  /**
   * @param dir - plugin data directory; created on first write.
   * @param limits - retention bounds; production uses {@link DEFAULT_LIMITS}.
   */
  constructor(dir: string = defaultDataDir(), limits: Partial<HistoryLimits> = {}) {
    this.dir = dir
    this.file = join(dir, 'state.json')
    this.turnsDir = join(dir, 'conversations')
    this.limits = { ...DEFAULT_LIMITS, ...limits }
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
      const stored = inputs.map(input => ({ ...boundTurn(input, this.limits.maxTurnChars), id: `t-${randomUUID()}`, at }))
      const before = record.turns.length
      record.turns = [...record.turns, ...stored]
      this.trimRecord(record)
      record.updatedAt = at
      record.title = this.titleFor(record)
      if (record.workspace === UNGROUPED) {
        const workspace = workspaceOf(inputs)
        if (workspace !== undefined) record.workspace = workspace
      }
      this.activeId = record.id
      this.prune()
      this.enforceBudget()
      // A trim either keeps a suffix (compaction) or dropped nothing; only the
      // latter can use the cheap append path.
      if (!this.rewrites.has(record.id) && record.turns.length === before + stored.length) {
        const pending = this.pendingAppends.get(record.id) ?? []
        pending.push(...stored)
        this.pendingAppends.set(record.id, pending)
      } else {
        this.rewrites.add(record.id)
        this.pendingAppends.delete(record.id)
      }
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
      this.rewrites.add(record.id)
      this.pendingAppends.delete(record.id)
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
      const hasField =
        patch.title !== undefined || patch.pinned !== undefined || patch.archived !== undefined
      if (!hasField) {
        // Defence in depth for direct callers: an empty patch must not move
        // updatedAt or the active pointer.
        return this.view(record)
      }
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
      if (index >= 0) {
        this.conversations.splice(index, 1)
        this.pendingAppends.delete(id)
        this.rewrites.delete(id)
        this.removals.add(id)
      }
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
      const removed = this.conversations.filter(record => record.workspace === key)
      for (const record of removed) {
        this.pendingAppends.delete(record.id)
        this.rewrites.delete(record.id)
        this.removals.add(record.id)
      }
      const removedIds = new Set(removed.map(record => record.id))
      this.conversations = this.conversations.filter(record => !removedIds.has(record.id))
      this.workspaces = this.workspaces.filter(workspace => workspace !== key)
      delete this.workspaceNames[key]
      if (removedIds.has(this.activeId)) this.activeId = ''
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

  /** Drop oldest turns until a conversation fits its own byte budget. */
  private trimRecord(record: ConversationRecord): void {
    if (record.turns.length > this.limits.maxTurns) {
      record.turns = record.turns.slice(-this.limits.maxTurns)
    }
    let bytes = recordBytes(record.turns)
    while (bytes > this.limits.maxConversationBytes && record.turns.length > 1) {
      record.turns.shift()
      bytes = recordBytes(record.turns)
    }
  }

  /**
   * Drop least-recently-used conversations, then trim turns, until the whole
   * set fits the state budget. The active conversation is kept longest.
   */
  private enforceBudget(): void {
    for (const record of this.conversations) this.trimRecord(record)
    let total = this.stateBytes()
    if (total <= this.limits.maxStateBytes) return

    const byAge = [...this.conversations].sort((left, right) => left.updatedAt - right.updatedAt)
    for (const record of byAge) {
      if (total <= this.limits.maxStateBytes || this.conversations.length <= 1) break
      if (record.id === this.activeId) continue
      total -= recordBytes(record.turns)
      this.conversations = this.conversations.filter(item => item.id !== record.id)
      this.pendingAppends.delete(record.id)
      this.rewrites.delete(record.id)
      this.removals.add(record.id)
    }

    // One conversation can still exceed the budget on its own; keep the newest
    // turns only, never a partial turn.
    for (const record of this.conversations) {
      while (this.stateBytes() > this.limits.maxStateBytes && record.turns.length > 1) {
        record.turns.shift()
        this.rewrites.add(record.id)
        this.pendingAppends.delete(record.id)
      }
    }
  }

  private stateBytes(): number {
    return this.conversations.reduce((sum, record) => sum + recordBytes(record.turns) + 256, 0)
  }

  /** Bound the rail to the configured conversation count, oldest first. */
  private prune(): void {
    if (this.conversations.length <= this.limits.maxConversations) return
    const oldest = [...this.conversations]
      .filter(record => record.id !== this.activeId)
      .sort((left, right) => left.updatedAt - right.updatedAt)
    while (
      this.conversations.length > this.limits.maxConversations &&
      oldest.length > 0
    ) {
      const record = oldest.shift() as ConversationRecord
      this.conversations = this.conversations.filter(item => item.id !== record.id)
      this.pendingAppends.delete(record.id)
      this.rewrites.delete(record.id)
      this.removals.add(record.id)
    }
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private turnsFile(id: string): string {
    const safe = id.replace(/[^A-Za-z0-9_-]/g, '_')
    return join(this.turnsDir, `${safe}.ndjson`)
  }

  private async load(): Promise<void> {
    if (this.loaded) return
    this.loaded = true
    let migrated = false
    try {
      const raw = await readFile(this.file, 'utf8')
      const parsed = JSON.parse(raw) as LegacyState
      if (parsed.version === STATE_VERSION && Array.isArray(parsed.conversations)) {
        this.conversations = parsed.conversations.filter(isConversationMeta).map(meta => ({
          ...meta,
          workspace: meta.workspace.trim().slice(0, 260) || UNGROUPED,
          pinned: meta.pinned === true,
          archived: meta.archived === true,
          turns: [],
        }))
        for (const record of this.conversations) await this.loadTurns(record)
        this.workspaceNames = sanitizeNames(parsed.workspaceNames)
        this.workspaces = sanitizeWorkspaces(parsed.workspaces)
        this.activeId = typeof parsed.activeId === 'string' ? parsed.activeId : ''
      } else if (Array.isArray(parsed.conversations)) {
        // v2/v3: transcripts were embedded in state.json.
        this.conversations = parsed.conversations
          .filter(isLegacyConversation)
          .map(record => ({
            ...record,
            workspace: record.workspace.trim().slice(0, 260) || UNGROUPED,
            pinned: record.pinned === true,
            archived: record.archived === true,
            turns: (record.turns as unknown[])
              .filter(isTurn)
              .map(turn => boundTurn(turn, this.limits.maxTurnChars))
              .slice(-this.limits.maxTurns),
          }))
          .slice(-this.limits.maxConversations)
        this.workspaceNames = sanitizeNames(parsed.workspaceNames)
        this.workspaces = sanitizeWorkspaces(parsed.workspaces)
        this.activeId = typeof parsed.activeId === 'string' ? parsed.activeId : ''
        migrated = true
      } else if (Array.isArray(parsed.turns)) {
        // v1: one implicit transcript becomes the first conversation.
        const turns = parsed.turns.filter(isTurn).map(turn => boundTurn(turn, this.limits.maxTurnChars)).slice(-this.limits.maxTurns)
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
        migrated = true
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
    this.enforceBudget()
    if (migrated) {
      // Rewrite once: metadata into state.json, transcripts into NDJSON files.
      for (const record of this.conversations) this.rewrites.add(record.id)
      await this.persist()
    }
  }

  /** Read one conversation's NDJSON; a torn final line is ignored. */
  private async loadTurns(record: ConversationRecord): Promise<void> {
    let raw = ''
    try {
      raw = await readFile(this.turnsFile(record.id), 'utf8')
    } catch {
      return
    }
    const turns: StoredTurn[] = []
    for (const line of raw.split('\n')) {
      if (line.trim() === '') continue
      try {
        const parsed: unknown = JSON.parse(line)
        if (isTurn(parsed)) turns.push(boundTurn(parsed, this.limits.maxTurnChars))
      } catch {
        // A torn append must not hide the rest of the transcript.
      }
    }
    const kept = turns.slice(-this.limits.maxTurns)
    record.turns = kept
    if (kept.length !== turns.length) this.rewrites.add(record.id)
  }

  private async persist(): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    for (const id of this.removals) {
      await rm(this.turnsFile(id), { force: true }).catch(() => undefined)
    }
    this.removals.clear()

    for (const record of this.conversations) {
      const appended = this.pendingAppends.get(record.id)
      if (this.rewrites.has(record.id)) {
        await this.writeTurns(record)
      } else if (appended !== undefined && appended.length > 0) {
        await this.appendTurns(record.id, appended)
      }
      this.pendingAppends.delete(record.id)
      this.rewrites.delete(record.id)
    }

    const state: StateFileV4 = {
      version: STATE_VERSION,
      activeId: this.activeId,
      conversations: this.conversations.map(record => ({
        id: record.id,
        title: record.title,
        workspace: record.workspace,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        pinned: record.pinned,
        archived: record.archived,
        turnCount: record.turns.length,
      })),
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

  /** Append only the new rows; the transcript file stays append-only. */
  private async appendTurns(id: string, turns: StoredTurn[]): Promise<void> {
    await mkdir(this.turnsDir, { recursive: true })
    const payload = turns.map(turn => `${JSON.stringify(turn)}\n`).join('')
    await appendFile(this.turnsFile(id), payload, 'utf8')
  }

  /** Atomic full rewrite used for compaction, clear and migration. */
  private async writeTurns(record: ConversationRecord): Promise<void> {
    await mkdir(this.turnsDir, { recursive: true })
    const file = this.turnsFile(record.id)
    const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`
    const payload =
      record.turns.length === 0 ? '' : `${record.turns.map(turn => JSON.stringify(turn)).join('\n')}\n`
    let renamed = false
    try {
      await writeFile(tmp, payload, 'utf8')
      await rename(tmp, file)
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

function sanitizeNames(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const names: Record<string, string> = {}
  for (const [key, name] of Object.entries(value)) {
    if (typeof name !== 'string') continue
    const title = name.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (title !== '') names[key.trim().slice(0, 260)] = title
  }
  return names
}

function sanitizeWorkspaces(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const key = normalizeWorkspace(entry)
    if (key === '' || key === UNGROUPED || result.includes(key)) continue
    result.push(key)
  }
  return result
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

const MAX_TRACE_ROWS = 200
const MAX_ACTIVITY_ROWS = 100
const MAX_TRACE_CHARS = 8_000
const MAX_ACTIVITY_CHARS = 8_000
const MAX_CONTEXT_CHARS = 2_000

/**
 * Clamp one turn before it is stored.
 *
 * The page already truncates tool output for display; persisting megabytes of
 * raw text buys nothing and is exactly what pushed the old single-file format
 * toward V8's string ceiling.
 *
 * @param input - turn as produced by the agent loop.
 * @param maxChars - UTF-16 budget for the answer text.
 * @returns the same turn with oversized string fields truncated.
 */
function boundTurn<T extends TurnInput>(input: T, maxChars: number): T {
  let truncated = false
  const text = truncateText(input.text, maxChars)
  truncated ||= text.truncated
  const trace = input.trace === undefined ? undefined : boundTrace(input.trace)
  truncated ||= trace?.truncated === true
  const activity = input.activity === undefined ? undefined : boundActivity(input.activity)
  truncated ||= activity?.truncated === true
  const context = input.context === undefined ? undefined : boundContext(input.context)
  truncated ||= context?.truncated === true
  return {
    ...input,
    text: text.text,
    ...(trace === undefined ? {} : { trace: trace.rows }),
    ...(activity === undefined ? {} : { activity: activity.rows }),
    ...(context === undefined ? {} : { context: context.rows }),
    ...(truncated ? { truncated: true as const } : {}),
  }
}

function boundTrace(trace: ToolTrace[]): { rows: ToolTrace[]; truncated: boolean } {
  let truncated = trace.length > MAX_TRACE_ROWS
  const rows = trace.slice(-MAX_TRACE_ROWS).map(row => {
    const args = clip(row.arguments, MAX_TRACE_CHARS)
    const result = row.result === undefined ? { text: '', changed: false } : clip(row.result, MAX_TRACE_CHARS)
    truncated ||= args.changed || result.changed
    return {
      ...row,
      arguments: args.text,
      ...(row.result === undefined ? {} : { result: result.text }),
    }
  })
  return { rows, truncated }
}

function boundActivity(activity: NonNullable<StoredTurn['activity']>): {
  rows: NonNullable<StoredTurn['activity']>
  truncated: boolean
} {
  let truncated = activity.length > MAX_ACTIVITY_ROWS
  const rows = activity.slice(-MAX_ACTIVITY_ROWS).map(row => {
    const text = clip(row.text, MAX_ACTIVITY_CHARS)
    const detail = row.detail === undefined ? undefined : clip(row.detail, MAX_ACTIVITY_CHARS)
    const output = row.output === undefined ? undefined : clip(row.output, MAX_ACTIVITY_CHARS)
    truncated ||= text.changed || detail?.changed === true || output?.changed === true
    return {
      ...row,
      text: text.text,
      ...(detail === undefined ? {} : { detail: detail.text }),
      ...(output === undefined ? {} : { output: output.text }),
    }
  })
  return { rows, truncated }
}

function boundContext(context: NonNullable<StoredTurn['context']>): {
  rows: NonNullable<StoredTurn['context']>
  truncated: boolean
} {
  let truncated = false
  const rows = context.map(row => {
    if (row.detail === undefined) return row
    const detail = clip(row.detail, MAX_CONTEXT_CHARS)
    truncated ||= detail.changed
    return { ...row, detail: detail.text }
  })
  return { rows, truncated }
}

function clip(text: string, limit: number): { text: string; changed: boolean } {
  if (text.length <= limit) return { text, changed: false }
  return { text: `${text.slice(0, limit)}…`, changed: true }
}

/** Rough UTF-8 bytes of a bounded turn list; safe after {@link boundTurn}. */
function recordBytes(turns: StoredTurn[]): number {
  let bytes = 0
  for (const turn of turns) bytes += Buffer.byteLength(JSON.stringify(turn), 'utf8') + 1
  return bytes
}

function isConversationMeta(value: unknown): value is ConversationMeta {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    /^c-[A-Za-z0-9-]{1,64}$/.test(record.id) &&
    typeof record.title === 'string' &&
    typeof record.workspace === 'string' &&
    typeof record.createdAt === 'number' &&
    typeof record.updatedAt === 'number'
  )
}

interface LegacyConversation extends Omit<ConversationMeta, 'turnCount'> {
  turns: unknown
}

function isLegacyConversation(value: unknown): value is LegacyConversation {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    /^c-[A-Za-z0-9-]{1,64}$/.test(record.id) &&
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
