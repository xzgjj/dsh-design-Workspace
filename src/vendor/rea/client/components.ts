/**
 * Workbench UI, rendered as the main panel behind the left-rail entry.
 *
 * The conversation is the page: the thread owns the width, the composer docks
 * under it, and the analysis controls live in a narrow rail on the right. This
 * mirrors the host conversation page (one scrolling transcript, one composer)
 * while keeping REA-specific controls out of the message flow.
 *
 * The component tree is built with the host-provided React runtime; the module
 * itself never imports React at runtime. Every visible string goes through the
 * bound locale translator.
 */

import type { CSSProperties, FC, ReactElement, ReactNode } from 'react'
import type * as ReactNamespace from 'react'

import {
  JOB_KINDS,
  MAX_DROP_FILE_BYTES,
  formatDuration,
  formatElapsed,
  type CatalogCapabilities,
  type CatalogView,
  type ChatHistoryView,
  type ConversationSearchHit,
  type ConversationSummary,
  type ContextItem,
  type DirView,
  type DriveListView,
  type JobKind,
  type JobRequest,
  type JobView,
  type ModelCatalogView,
  type ModelChoice,
  type RunStats,
  type StatusSnapshot,
  type StoredTurn,
  type SubagentListView,
  type SubagentView,
  type ToolTrace,
} from '../shared/contract.js'
import { activityFromTurn, applyActivity, settleActivity, upgradeActivity, type ActivityItem } from './activity.js'
import { parseInline, parseMarkdown, type InlineToken, type MarkdownBlock } from './markdown.js'

/** Bounded cache so remounted rows do not re-parse the same historical answer. */
const MARKDOWN_CACHE = new Map<string, MarkdownBlock[]>()
const MARKDOWN_CACHE_LIMIT = 400

function markdownBlocks(text: string): MarkdownBlock[] {
  const cached = MARKDOWN_CACHE.get(text)
  if (cached !== undefined) {
    // Refresh LRU position.
    MARKDOWN_CACHE.delete(text)
    MARKDOWN_CACHE.set(text, cached)
    return cached
  }
  const blocks = parseMarkdown(text)
  MARKDOWN_CACHE.set(text, blocks)
  if (MARKDOWN_CACHE.size > MARKDOWN_CACHE_LIMIT) {
    const oldest = MARKDOWN_CACHE.keys().next()
    if (!oldest.done) MARKDOWN_CACHE.delete(oldest.value)
  }
  return blocks
}
import { showsComposer, sortSubagents } from './subagents.js'
import { EMPTY_TRAJECTORY, buildTrajectory, roundPreview, withLiveRound } from './trajectory.js'
import {
  ApiError,
  addWorkspace,
  cancelChatTurn,
  cancelJob,
  cancelSubagent,
  chatStream,
  createConversation,
  deleteConversation,
  deleteWorkspace,
  getCatalog,
  getHistory,
  getModels,
  getStatus,
  getSubagents,
  importDroppedFile,
  isFinished,
  listDirectory,
  listDrives,
  listJobs,
  pickFolder,
  renameWorkspace,
  restartServer,
  searchConversations,
  startJob,
  updateConversation,
  waitForJob,
  type FetchLike,
} from './api.js'
import { CONTRACT_VERSION } from '../shared/contract.js'
import { toolSummary } from './tool-locale.js'
import { thinkingHead, thinkingTail, presentToolCall } from '../shared/tool-presentation.js'

/** The host-provided React runtime. */
export type ReactApi = typeof ReactNamespace

/** Workbench tabs; the conversation is the home tab. */
type TabId = 'chat' | 'jobs' | 'engines' | 'catalog' | 'models'

/** Translator bound to the plugin namespace. */
export type Translate = (key: string, params?: Record<string, unknown>) => string

/** Dependencies the workbench needs from the plugin half. */
export interface WorkbenchDeps {
  fetchImpl: FetchLike
  t: Translate
}

const SELECTOR_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  'function',
  'decompile',
  'search',
  'instructions',
])

/** Engines the dropdown offers; `auto` lets the model pick from the catalog. */
const ENGINE_OPTIONS = ['auto', 'ghidra', 'ida', 'hopper', 'kuna'] as const
type EngineOption = (typeof ENGINE_OPTIONS)[number]

const DONE_STATES = new Set(['succeeded', 'failed', 'canceled'])

/** Inline style helper for the few properties classes cannot express. */
const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

/** Event shapes the DOM gives us; typed locally to avoid a React dependency. */
type InputEvent = { target: { value: string } }
type KeyEvent = { key: string; shiftKey: boolean; preventDefault: () => void }

/** Words a caller injects so the message follows the active locale. */
export interface AnalysisWords {
  /** Template with `{target}`, `{kind}`, `{selector}` and `{provider}` slots. */
  template: string
  /** Localized label for the selected operation. */
  kind: string
  /** Localized fallback when no provider is set. */
  provider: string
  /** Localized fallback when the operation has no selector. */
  noSelector: string
}

/**
 * Compose the chat message that replaces the old “run job” button.
 *
 * The analysis now happens in the conversation: this text goes through the
 * normal SSE turn, the Agent calls the REA tools, and its reply is the answer.
 *
 * @param request - validated target/kind/selector/provider from the controls.
 * @param words - localized template and fallbacks.
 * @returns one user message with no template slots left.
 */
export function composeAnalysisMessage(
  request: { kind: JobKind; target?: string; selector?: string; provider?: string },
  words: AnalysisWords,
): string {
  return words.template
    .replaceAll('{target}', request.target ?? '')
    .replaceAll('{kind}', words.kind)
    .replaceAll('{selector}', request.selector ?? words.noSelector)
    .replaceAll('{provider}', request.provider ?? words.provider)
}

/**
 * Build the workbench component.
 *
 * @param React - host React runtime.
 * @param deps - fetch and translator.
 * @returns the component registered as the main panel body.
 */
export function createWorkbench(React: ReactApi, deps: WorkbenchDeps): FC {
  const h = React.createElement
  const tr: Translate = (key, params) => {
    const template = deps.t(key)
    if (params === undefined) return template
    return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
      params[name] === undefined ? `{${name}}` : String(params[name]),
    )
  }

  const CapabilityPanel = createCapabilityPanel(React, tr)

  function Pill(props: { tone: 'ok' | 'warn' | 'err' | 'idle'; label: string }): ReactElement {
    return h(
      'span',
      { className: 'drea-pill' },
      h('span', { className: `drea-dot ${props.tone}` }),
      props.label,
    )
  }

  function EngineRow(props: {
    label: string
    ok: boolean
    detail: string
    path: string
  }): ReactElement {
    return h(
      'div',
      { className: 'drea-engine' },
      h(
        'div',
        { style: { minWidth: 0 } },
        h(
          'div',
          { className: 'drea-engine-name' },
          h('span', { className: `drea-dot ${props.ok ? 'ok' : 'err'}` }),
          props.label,
        ),
        h('div', { className: 'drea-engine-path' }, props.path),
      ),
      h(
        'span',
        { className: 'drea-hint', style: { whiteSpace: 'nowrap' } },
        props.ok ? props.detail : tr('engine.missing'),
      ),
    )
  }

  function Panel(props: { title: string; hint?: string; actions?: ReactNode; children?: ReactNode }): ReactElement {
    return h(
      'section',
      { className: 'drea-panel' },
      h(
        'div',
        { className: 'drea-panel-head' },
        h(
          'div',
          null,
          h('h2', { className: 'drea-panel-title' }, props.title),
          props.hint === undefined ? null : h('p', { className: 'drea-hint' }, props.hint),
        ),
        props.actions ?? null,
      ),
      props.children,
    )
  }

  function Engines(props: {
    status: StatusSnapshot | null
    onRefresh: () => void
    onRestart: () => void
    restarting: boolean
  }): ReactElement {
    const runtime = props.status?.runtime
    return h(
      Panel,
      {
        title: tr('engine.title'),
        actions: h(
          'div',
          { className: 'drea-toolbar' },
          h(
            'button',
            { type: 'button', className: 'drea-btn', onClick: props.onRestart, disabled: props.restarting },
            tr('engine.restart'),
          ),
          h('button', { type: 'button', className: 'drea-btn', onClick: props.onRefresh }, tr('engine.recheck')),
        ),
      },
      runtime === undefined || runtime === null
        ? h('p', { className: 'drea-empty' }, '—')
        : h(
            'div',
            null,
            h(EngineRow, {
              label: tr('engine.node'),
              ok: runtime.nodeCompatible,
              detail: `${runtime.nodeVersion ?? '—'}`,
              path: runtime.nodePath,
            }),
            h(EngineRow, {
              label: tr('engine.rea'),
              ok: runtime.reaInstalled && runtime.reaSupported,
              detail:
                runtime.reaVersion === undefined
                  ? '—'
                  : runtime.reaSupported
                    ? runtime.reaVersion
                    : `${runtime.reaVersion} (${tr('engine.unsupported')})`,
              path: runtime.reaScript,
            }),
            h(EngineRow, {
              label: tr('engine.ghidra'),
              ok: runtime.ghidraPresent,
              detail: `${runtime.ghidraVersion ?? '—'}`,
              path: runtime.ghidraPath,
            }),
            h(EngineRow, {
              label: tr('engine.java'),
              ok: runtime.javaPresent,
              detail: `${runtime.javaVersion ?? '—'}`,
              path: runtime.javaPath,
            }),
          ),
    )
  }

  function Catalog(props: { catalog: CatalogView | null }): ReactElement {
    const [filter, setFilter] = React.useState('')
    const families = props.catalog?.families ?? []
    const tools = families.flatMap(family => family.tools)
    const needle = filter.trim().toLowerCase()
    const visible =
      needle === ''
        ? tools
        : tools.filter(
            tool =>
              tool.name.toLowerCase().includes(needle) ||
              toolSummary(tool.name, tool.summary).toLowerCase().includes(needle),
          )
    return h(
      Panel,
      {
        title: tr('catalog.title'),
        hint: tr('catalog.families', { count: families.length }),
        actions: h('input', {
          className: 'drea-input drea-search',
          value: filter,
          placeholder: tr('catalog.search'),
          onChange: (event: InputEvent) => setFilter(event.target.value),
          style: { maxWidth: 220 },
        }),
      },
      h('p', { className: 'drea-hint' }, tr('catalog.callable')),
      visible.length === 0
        ? h('p', { className: 'drea-empty' }, tr('catalog.empty'))
        : h(
            'div',
            { className: 'drea-list' },
            ...visible.map(tool =>
              h(
                'div',
                { className: 'drea-tool', key: tool.name },
                h('span', { className: 'drea-tool-name' }, tool.name),
                h('span', { className: 'drea-tool-desc' }, toolSummary(tool.name, tool.summary)),
              ),
            ),
          ),
      props.catalog?.capabilities === undefined
        ? null
        : h(CapabilityPanel, { view: props.catalog.capabilities }),
    )
  }

  function Diagnostics(props: { jobs: JobView[]; onRefresh: () => void }): ReactElement {
    const recent = props.jobs.slice(0, 12)
    return h(
      Panel,
      {
        title: tr('diagnostics.title'),
        hint: tr('errors.title'),
        actions: h(
          'button',
          { type: 'button', className: 'drea-btn', onClick: props.onRefresh },
          tr('diagnostics.refresh'),
        ),
      },
      recent.length === 0
        ? h('p', { className: 'drea-empty' }, tr('diagnostics.empty'))
        : h(
            'div',
            { className: 'drea-list' },
            ...recent.map(job =>
              h(
                'div',
                { className: 'drea-tool', key: job.id },
                h('span', { className: 'drea-tool-name' }, `${job.kind} · ${tr(`analyze.states.${job.state}`)}`),
                h(
                  'span',
                  { className: 'drea-tool-desc' },
                  [
                    job.target === undefined ? '' : job.target,
                    job.error === undefined ? '' : `${job.error.code}: ${job.error.message}`,
                    job.durationMs === undefined
                      ? ''
                      : tr('analyze.duration', { duration: formatDuration(job.durationMs) }),
                  ]
                    .filter(part => part !== '')
                    .join(' · '),
                ),
              ),
            ),
          ),
    )
  }

  /**
   * Conversation tab: transcript, inline run activity, analysis controls and
   * the composer. The independent trajectory/stats tabs share the same turn
   * data but never repeat the target form.
   */
  function Thread(props: {
    status: StatusSnapshot | null
    workspaceOpen: boolean
    onWorkspaceClose: () => void
    model: ModelChoice | null
  }): ReactElement {
    const [turns, setTurns] = React.useState<StoredTurn[]>([])
    const [input, setInput] = React.useState('')
    const [live, setLive] = React.useState('')
    const [sending, setSending] = React.useState(false)
    const [stopping, setStopping] = React.useState(false)
    const [view, setView] = React.useState<'chat' | 'trajectory' | 'stats'>('chat')
    const [activity, setActivity] = React.useState<ActivityItem[]>([])
    const [liveStartedAt, setLiveStartedAt] = React.useState(0)
    const [clock, setClock] = React.useState(0)
    const [runStats, setRunStats] = React.useState<RunStats | null>(null)
    const [runContext, setRunContext] = React.useState<ContextItem[]>([])
    const [trace, setTrace] = React.useState<ToolTrace[]>([])
    const [planOnly, setPlanOnly] = React.useState(false)
    const [target, setTarget] = React.useState('')
    const [kind, setKind] = React.useState<JobKind>('analyze')
    const [selector, setSelector] = React.useState('')
    const [provider, setProvider] = React.useState<EngineOption>('auto')
    const [subagents, setSubagents] = React.useState<SubagentListView | null>(null)
    const [closingSubagent, setClosingSubagent] = React.useState('')
    const [job, setJob] = React.useState<JobView | null>(null)
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const [notice, setNotice] = React.useState<string | null>(null)
    const [picker, setPicker] = React.useState<{ dir: string; view: DirView | null; drives: DriveListView | null; loading: boolean } | null>(null)
    const [conversations, setConversations] = React.useState<ConversationSummary[]>([])
    const [conversationId, setConversationId] = React.useState('')
    const [workspace, setWorkspace] = React.useState('')
    const [workspaces, setWorkspaces] = React.useState<string[]>([])
    const [mention, setMention] = React.useState<{ query: string; entries: Array<{ name: string; path: string }>; loading: boolean } | null>(null)
    const [dropActive, setDropActive] = React.useState(false)
    const [dropBusy, setDropBusy] = React.useState(false)
    const [dropError, setDropError] = React.useState('')
    const [pickerMode, setPickerMode] = React.useState<'target' | 'mention'>('target')
    const [menu, setMenu] = React.useState<
      | { kind: 'workspace'; path: string; name: string; x: number; y: number }
      | { kind: 'conversation'; id: string; title: string; pinned: boolean; archived: boolean; x: number; y: number }
      | null
    >(null)
    const [dialog, setDialog] = React.useState<
      | { kind: 'rename-workspace'; path: string; value: string }
      | { kind: 'rename-conversation'; id: string; value: string }
      | { kind: 'delete-workspace'; path: string; name: string }
      | { kind: 'delete-conversation'; id: string; title: string }
      | null
    >(null)
    const [search, setSearch] = React.useState('')
    const [chatHits, setChatHits] = React.useState<ConversationSearchHit[]>([])
    const [searching, setSearching] = React.useState(false)
    const [recordId, setRecordId] = React.useState('')
    const abortRef = React.useRef<AbortController | null>(null)
    const stopRequestedRef = React.useRef(false)
    const scrollRef = React.useRef<{ scrollTop: number; scrollHeight: number } | null>(null)
    const panelRef = React.useRef<{ scrollTop: number; scrollHeight: number } | null>(null)

    /** Persist dropped files in order and append their `@path` tokens once. */
    const acceptDropFiles = React.useCallback(async (files: File[]): Promise<void> => {
      if (files.length === 0) return
      setDropBusy(true)
      setDropError('')
      setNotice(null)
      const paths: string[] = []
      const errors: string[] = []
      for (const file of files) {
        try {
          if (file.size === 0) throw new Error(tr('drop.empty', { name: file.name }))
          if (file.size > MAX_DROP_FILE_BYTES) {
            throw new Error(tr('drop.tooLarge', { name: file.name, size: formatBytes(MAX_DROP_FILE_BYTES) }))
          }
          const data = await fileToBase64(file)
          const imported = await importDroppedFile(deps.fetchImpl, file.name, data)
          paths.push(imported.path)
        } catch (caught) {
          errors.push(messageOf(caught))
        }
      }
      if (paths.length > 0) {
        const tokens = paths.map(path => mentionTokenForPath(path)).join(' ')
        setInput(previous => {
          const base = previous.replace(/\s+$/u, '')
          return `${base}${base === '' ? '' : ' '}${tokens} `
        })
        setNotice(tr('drop.added', { count: paths.length }))
      }
      if (errors.length > 0) setDropError(errors.join('；'))
      setDropBusy(false)
    }, [])

    // Whole-page file drop, mirroring the Harness composer: native drags pass
    // through unless they carry files, and a running turn refuses the batch.
    React.useEffect(() => {
      if (busy || sending || stopping) return
      let depth = 0
      const onEnter = (event: globalThis.DragEvent): void => {
        if (!hasFileDrag(event)) return
        event.preventDefault()
        depth += 1
        setDropActive(true)
      }
      const onOver = (event: globalThis.DragEvent): void => {
        if (!hasFileDrag(event)) return
        event.preventDefault()
        if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy'
      }
      const onLeave = (event: globalThis.DragEvent): void => {
        if (!hasFileDrag(event)) return
        depth = Math.max(0, depth - 1)
        if (depth === 0) setDropActive(false)
      }
      const onDrop = (event: globalThis.DragEvent): void => {
        if (!hasFileDrag(event)) return
        event.preventDefault()
        depth = 0
        setDropActive(false)
        void acceptDropFiles([...(event.dataTransfer?.files ?? [])])
      }
      const reset = (): void => {
        depth = 0
        setDropActive(false)
      }
      document.addEventListener('dragenter', onEnter)
      document.addEventListener('dragover', onOver)
      document.addEventListener('dragleave', onLeave)
      document.addEventListener('drop', onDrop)
      window.addEventListener('dragend', reset)
      return () => {
        document.removeEventListener('dragenter', onEnter)
        document.removeEventListener('dragover', onOver)
        document.removeEventListener('dragleave', onLeave)
        document.removeEventListener('drop', onDrop)
        window.removeEventListener('dragend', reset)
      }
    }, [acceptDropFiles, busy, sending, stopping])

    const kindLabel = (value: JobKind): string => tr(`analyze.kinds.${value}`)
    const needsSelector = SELECTOR_KINDS.has(kind)
    const groups = React.useMemo(
      () => groupByWorkspace(collapseEmptyConversations(conversations, conversationId), workspaces),
      [conversations, conversationId, workspaces],
    )
    const records = React.useMemo(() => conversationRecords(turns), [turns])
    const selectedRecord = React.useMemo(
      () => records.find(record => record.id === recordId) ?? null,
      [records, recordId],
    )

    React.useEffect(() => {
      let alive = true
      void getHistory(deps.fetchImpl)
        .then(view => {
          if (!alive) return
          applyHistory(view)
        })
        .catch(() => {
          /* empty conversation is a valid state */
        })
      return () => {
        alive = false
      }
    }, [])

    React.useEffect(() => {
      const current = conversationRecords(turns)
      if (current.length === 0) {
        setRecordId('')
        return
      }
      if (!current.some(record => record.id === recordId)) {
        setRecordId(current[current.length - 1]?.id ?? '')
      }
    }, [turns, recordId])

    React.useEffect(() => {
      const node = scrollRef.current
      if (node !== null && view === 'chat') node.scrollTop = node.scrollHeight
    }, [turns.length, live, job?.state, busy, activity.length, view])

    React.useEffect(() => {
      if (view === 'chat') {
        const node = scrollRef.current
        if (node !== null) node.scrollTop = node.scrollHeight
        return
      }
      const node = panelRef.current
      if (node !== null) node.scrollTop = 0
    }, [view])

    // One tick per second keeps “深度求索中，用时 3秒” honest without polling.
    React.useEffect(() => {
      if (!sending) return
      const timer = setInterval(() => setClock(Date.now()), 1000)
      return () => clearInterval(timer)
    }, [sending])

    // Stats is the management page; while a turn runs, keep the tree fresh so
    // a just-spawned child appears before its tool call settles.
    React.useEffect(() => {
      if (view !== 'stats' && !sending) return
      let alive = true
      const load = (): void => {
        void getSubagents(deps.fetchImpl, conversationId)
          .then(next => {
            if (!alive) return
            setSubagents(next)
          })
          .catch(() => {
            /* Empty is a valid state; a transient route failure must not shout. */
          })
      }
      load()
      const timer = setInterval(load, sending ? 3000 : 8000)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [view, sending, conversationId, trace.length])

    function applyHistory(view: ChatHistoryView): void {
      setTurns(view.turns)
      setConversations(view.conversations)
      setConversationId(view.conversationId)
      setWorkspace(view.workspace)
      setWorkspaces(view.workspaces)
      setNotice(null)
      const last = [...view.turns].reverse().find(turn => turn.role === 'assistant')
      setRunStats(last?.stats ?? null)
      setTrace(last?.trace ?? [])
    }

    async function switchConversation(id: string): Promise<void> {
      if (id === conversationId || sending || busy) return
      try {
        const view = await getHistory(deps.fetchImpl, id)
        applyHistory(view)
        setJob(null)
        setError(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    async function closeSubagent(id: string): Promise<void> {
      if (closingSubagent !== '' || id === '') return
      setClosingSubagent(id)
      try {
        await cancelSubagent(deps.fetchImpl, id)
        setSubagents(previous =>
          previous === null
            ? previous
            : {
                ...previous,
                subagents: previous.subagents.map(child =>
                  child.id === id ? { ...child, status: 'inactive' as const } : child,
                ),
              },
        )
      } catch {
        /* Keep the last snapshot; the next poll reconciles the real state. */
      } finally {
        setClosingSubagent('')
      }
    }

    /**
     * Create a conversation, optionally inside a specific workspace group.
     *
     * @param workspaceOverride - group path from the per-group plus button;
     *   omitted keeps the current conversation's folder.
     */
    async function newConversation(workspaceOverride?: string): Promise<void> {
      if (sending || busy) return
      try {
        const targetWorkspace = newConversationWorkspace(workspaceOverride, workspace, target)
        const view = await createConversation(deps.fetchImpl, targetWorkspace)
        applyHistory(view)
        setTurns([])
        setJob(null)
        setError(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    /**
     * Add a folder to the rail through the operating-system dialog.
     *
     * A canceled dialog is a no-op; it must never create a conversation.
     */
    async function chooseWorkspace(): Promise<void> {
      try {
        const start =
          workspace !== '' && workspace !== '未分组'
            ? workspace
            : target.trim() === ''
              ? undefined
              : parentDir(target)
        const picked = await pickFolder(deps.fetchImpl, start)
        if (picked.path === null) return
        applyHistory(await addWorkspace(deps.fetchImpl, picked.path))
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    async function patchConversation(
      id: string,
      patch: { title?: string; pinned?: boolean; archived?: boolean },
    ): Promise<void> {
      try {
        applyHistory(await updateConversation(deps.fetchImpl, id, patch))
        setMenu(null)
        setDialog(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    async function removeConversation(id: string): Promise<void> {
      try {
        const view = await deleteConversation(deps.fetchImpl, id)
        applyHistory(view)
        setTurns(view.turns)
        setJob(null)
        setMenu(null)
        setDialog(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    async function renameWorkspaceTo(path: string, name: string): Promise<void> {
      try {
        applyHistory(await renameWorkspace(deps.fetchImpl, path, name))
        setDialog(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    async function removeWorkspaceAt(path: string): Promise<void> {
      try {
        const view = await deleteWorkspace(deps.fetchImpl, path)
        applyHistory(view)
        setTurns(view.turns)
        setJob(null)
        setDialog(null)
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      }
    }

    React.useEffect(() => {
      const query = search.trim()
      if (query === '') {
        setChatHits([])
        setSearching(false)
        return
      }
      let alive = true
      setSearching(true)
      const timer = setTimeout(() => {
        void searchConversations(deps.fetchImpl, query)
          .then(hits => {
            if (alive) setChatHits(hits)
          })
          .catch(caught => {
            if (!alive) return
            setError(tr('errors.requestFailed', { message: messageOf(caught) }))
          })
          .finally(() => {
            if (alive) setSearching(false)
          })
      }, 320)
      return () => {
        alive = false
        clearTimeout(timer)
      }
    }, [search])

    function insertMention(path: string): void {
      const text = input.replace(/(^|\s)@[^\s@]*$/, `$1@${path} `)
      setInput(text.endsWith(' ') ? text : `${text} `)
      if (target.trim() === '') setTarget(path)
      setPickerMode('target')
    }

    React.useEffect(() => {
      const token = mentionToken(input)
      if (token === null) {
        setMention(null)
        return
      }
      let alive = true
      const start = target.trim() === '' ? pickerRoot(props.status, target) : target.trim()
      setMention({ query: token, entries: [], loading: true })
      void listDirectory(deps.fetchImpl, start)
        .catch(() => listDirectory(deps.fetchImpl, parentDir(start)))
        .then(view => {
          if (!alive) return
          const needle = token.toLowerCase()
          const entries = view.entries
            .filter(entry => !entry.isDirectory)
            .filter(entry => needle === '' || entry.name.toLowerCase().includes(needle))
            .slice(0, 12)
            .map(entry => ({ name: entry.name, path: entry.path }))
          setMention({ query: token, entries, loading: false })
        })
        .catch(() => {
          if (alive) setMention({ query: token, entries: [], loading: false })
        })
      return () => {
        alive = false
      }
    }, [input, target, props.status])

    async function runJob(request: JobRequest): Promise<void> {
      const controller = new AbortController()
      abortRef.current = controller
      setBusy(true)
      setError(null)
      setJob(null)
      try {
        const created = await startJob(deps.fetchImpl, request)
        setJob(created)
        const finished = await waitForJob(deps.fetchImpl, created.id, { signal: controller.signal })
        setJob(finished)
      } catch (caught) {
        if (!(caught instanceof ApiError && caught.code === 'CANCELED')) {
          setError(tr('errors.requestFailed', { message: messageOf(caught) }))
        }
      } finally {
        abortRef.current = null
        setBusy(false)
      }
    }

    function requestFromFields(): JobRequest | null {
      const trimmed = target.trim()
      if (kind !== 'doctor' && trimmed === '') {
        setError(tr('analyze.targetRequired'))
        return null
      }
      if (needsSelector && selector.trim() === '') {
        setError(tr('analyze.selectorRequired'))
        return null
      }
      const request: JobRequest = { kind }
      if (kind !== 'doctor') request.target = trimmed
      if (needsSelector) request.selector = selector.trim()
      // `auto` leaves provider unset so the Agent chooses from the live catalog.
      if (provider !== 'auto') request.provider = provider
      return request
    }

    function lastResultSummary(): JobView | null {
      return job === null || job.result === undefined ? null : job
    }

    async function send(override?: string): Promise<void> {
      const text = (override ?? input).trim()
      if (text === '' || sending || stopping || busy) return
      if (override === undefined) setInput('')
      setSending(true)
      setStopping(false)
      stopRequestedRef.current = false
      setError(null)
      setNotice(null)
      setLive('')
      setRunStats(null)
      setTrace([])
      setActivity([])
      setRunContext([])
      setLiveStartedAt(Date.now())
      const pendingId = `pending-${Date.now()}`
      setTurns(previous => [
        ...previous,
        { id: pendingId, role: 'user', text, at: Date.now() },
      ])
      const controller = new AbortController()
      abortRef.current = controller
      try {
        const response = await chatStream(
          deps.fetchImpl,
          {
            message: text,
            lastResult: summaryOf(lastResultSummary()),
            ...(conversationId === '' ? {} : { conversationId }),
            ...(props.model === null ? {} : { model: props.model }),
          },
          {
            onDelta: delta => setLive(previous => previous + delta),
            onEvent: event => {
              setActivity(previous => applyActivity(previous, event))
              if (event.type === 'context') setRunContext(event.items)
              if (event.type === 'stats') setRunStats(event.stats)
              if (event.type === 'tool' && event.phase === 'call') {
                setTrace(previous => [
                  ...previous,
                  { callId: event.callId, name: event.name, arguments: event.arguments ?? '' },
                ])
              }
              if (event.type === 'tool' && event.phase === 'result') {
                setTrace(previous =>
                  previous.map(item =>
                    item.callId === event.callId
                      ? { ...item, result: event.result, ok: event.ok }
                      : item,
                  ),
                )
              }
            },
          },
          controller.signal,
        )
        setLive('')
        setActivity([])
        setLiveStartedAt(0)
        if (response.stats !== undefined) setRunStats(response.stats)
        if (response.trace !== undefined) setTrace(response.trace)
        const stored = response.turns
        if (stored === undefined) {
          setTurns(previous => [
            ...previous.filter(turn => turn.id !== pendingId),
            { id: `local-${previous.length}`, role: 'user', text, at: Date.now() },
            {
              id: `local-${previous.length + 1}`,
              role: 'assistant',
              text: response.reply === '' ? tr('chat.noReply') : response.reply,
              at: Date.now(),
              ...(response.ops.length === 0 ? {} : { ops: response.ops }),
              ...(response.activity === undefined ? {} : { activity: response.activity }),
            },
          ])
        } else {
          setTurns(stored)
        }
        if (response.conversationId !== undefined) setConversationId(response.conversationId)
        void getHistory(deps.fetchImpl, response.conversationId)
          .then(view => {
            setConversations(view.conversations)
            setWorkspace(view.workspace)
          })
          .catch(() => {})

        const op = response.ops[0]
        if (op === undefined) return
        const nextTarget = op.target ?? target
        setKind(op.kind)
        setTarget(nextTarget)
        if (op.selector !== undefined) setSelector(op.selector)
        if (op.provider !== undefined) {
          const known = ENGINE_OPTIONS.find(option => option === op.provider)
          setProvider(known ?? 'auto')
        }
        if (planOnly) {
          setTurns(previous => [
            ...previous,
            {
              id: `plan-${previous.length}`,
              role: 'assistant',
              text: tr('menu.planPreview', {
                kind: kindLabel(op.kind),
                target: nextTarget,
                selector: op.selector ?? '—',
              }),
              at: Date.now(),
            },
          ])
          return
        }
        const request: JobRequest = { kind: op.kind }
        if (op.kind !== 'doctor') request.target = nextTarget
        if (SELECTOR_KINDS.has(op.kind) && (op.selector ?? selector).trim() !== '') {
          request.selector = op.selector ?? selector
        }
        const nextProvider = op.provider ?? provider
        if (nextProvider.trim() !== '') request.provider = nextProvider.trim()
        await runJob(request)
      } catch (caught) {
        const canceled =
          (caught instanceof ApiError && caught.code === 'CANCELED') || controller.signal.aborted
        if (canceled) {
          setError(null)
          setNotice(stopRequestedRef.current ? tr('chat.stopped') : tr('chat.busy'))
        } else {
          setError(tr('chat.error', { message: messageOf(caught) }))
        }
        setInput(current => (current.trim() === '' ? text : current))
      } finally {
        abortRef.current = null
        stopRequestedRef.current = false
        setStopping(false)
        setLive('')
        setActivity(previous => settleActivity(previous))
        setLiveStartedAt(0)
        setSending(false)
      }
    }

    function stop(): void {
      if (sending) {
        stopRequestedRef.current = true
        setStopping(true)
      }
      if (sending && !busy) {
        // Keep the SSE open so the Host can settle the turn and emit CANCELED.
        if (conversationId === '') abortRef.current?.abort()
        else {
          void cancelChatTurn(deps.fetchImpl, conversationId)
            .then(result => {
              if (!result.canceled) abortRef.current?.abort()
            })
            .catch(() => abortRef.current?.abort())
        }
      } else {
        abortRef.current?.abort()
      }
      const current = job
      if (current !== null && !isFinished(current)) {
        void cancelJob(deps.fetchImpl, current.id)
          .then(done => setJob(done))
          .catch(() => {})
      }
    }

    async function openPicker(startPath: string): Promise<void> {
      const dir = startPath.trim() === '' ? pickerRoot(props.status, target) : parentDir(startPath.trim())
      setPicker({ dir, view: null, drives: null, loading: true })
      try {
        const [view, drives] = await Promise.all([
          listDirectory(deps.fetchImpl, dir),
          listDrives(deps.fetchImpl).catch(() => null),
        ])
        setPicker({ dir: view.dir, view, drives, loading: false })
      } catch (caught) {
        setPicker(null)
        setError(tr('picker.failed', { message: messageOf(caught) }))
      }
    }

    async function browse(dir: string): Promise<void> {
      setPicker(previous => (previous === null ? previous : { ...previous, loading: true }))
      try {
        const view = await listDirectory(deps.fetchImpl, dir)
        setPicker(previous =>
          previous === null
            ? previous
            : { dir: view.dir, view, drives: previous.drives, loading: false },
        )
      } catch (caught) {
        setError(tr('picker.failed', { message: messageOf(caught) }))
        setPicker(previous => (previous === null ? previous : { ...previous, loading: false }))
      }
    }

    const slashOpen = input.startsWith('/') && !input.includes(' ')
    const slashItems: Array<{ id: string; label: string; desc: string; apply: () => void }> = [
      {
        id: 'file',
        label: tr('menu.file'),
        desc: tr('menu.fileDesc'),
        apply: () => {
          void openPicker(target.trim())
        },
      },
      { id: 'goal', label: tr('menu.goal'), desc: tr('menu.goalDesc'), apply: () => setInput('目标：') },
      {
        id: 'plan',
        label: tr('menu.plan'),
        desc: tr('menu.planDesc'),
        apply: () => {
          setPlanOnly(value => !value)
          setInput('')
        },
      },
      ...(['analyze', 'function', 'decompile', 'search', 'instructions'] as JobKind[]).map(value => ({
        id: value,
        label: kindLabel(value),
        desc: tr('menu.toolDesc'),
        apply: () => setInput(`/${value} `),
      })),
    ]

    const active = busy || sending
    const result = job?.result

    const chatScroll = h(
      'div',
      {
        className: 'drea-thread-scroll',
        ref: (node: HTMLElement | null) => {
          scrollRef.current = node
        },
      },
        turns.length === 0 && live === ''
          ? h(
              'div',
              { className: 'drea-welcome' },
              h('h2', { className: 'drea-welcome-title' }, tr('chat.welcomeTitle')),
              h('p', { className: 'drea-welcome-text' }, tr('chat.empty')),
              h(
                'div',
                { className: 'drea-examples' },
                ...chatExamples(tr).map(example =>
                  h(
                    'button',
                    {
                      key: example,
                      type: 'button',
                      className: 'drea-chip',
                      onClick: () => setInput(example),
                    },
                    example,
                  ),
                ),
              ),
            )
          : h(
              'div',
              { className: 'drea-turns' },
              ...turns.map((turn, index) =>
                h(MemoTurnRow, {
                  key: turn.id ?? `${index}-${turn.role}`,
                  turn,
                  streamed: false,
                  running: false,
                }),
              ),
              live === '' && activity.length === 0
                ? null
                : h(MemoTurnRow, {
                    key: 'live',
                    turn: { id: 'live', role: 'assistant', text: live, at: Date.now() },
                    streamed: true,
                    running: sending,
                    activity,
                    elapsedMs: Math.max(0, (clock === 0 ? Date.now() : clock) - liveStartedAt),
                  }),
              sending && activity.length === 0
                ? h(
                    'div',
                    { className: 'drea-live-status' },
                    `${tr('chat.deepSearching')}，${tr('chat.elapsed', {
                      duration: formatElapsed(Math.max(0, (clock === 0 ? Date.now() : clock) - liveStartedAt)),
                    })}`,
                  )
                : null,
              job === null
                ? null
                : h(JobCard, { job, result, onCancel: stop }),
            ),
      )
    const noticeBanner =
      notice === null
        ? null
        : h(
            'div',
            { className: 'drea-notice drea-thread-notice', role: 'status' },
            h('span', { className: 'drea-notice-text' }, notice),
          )
    const errorBanner =
      error === null
        ? null
        : h(
            'div',
            { className: 'drea-error drea-thread-error', role: 'alert' },
            h('span', { className: 'drea-error-title' }, tr('chat.failed')),
            h('span', { className: 'drea-error-text' }, error),
          )
    const composer = h(
      'div',
      { className: 'drea-composer' },
        dropBusy || dropError !== ''
          ? h(
              'div',
              { className: dropError === '' ? 'drea-drop-status' : 'drea-drop-error', role: dropError === '' ? 'status' : 'alert' },
              dropError === '' ? tr('drop.importing') : dropError,
            )
          : null,
        h(
          'div',
          { className: 'drea-composer-box' },
          mention !== null
            ? h(
                'div',
                { className: 'drea-mention' },
                h('div', { className: 'drea-mention-head' }, tr('mention.title')),
                mention.loading
                  ? h('p', { className: 'drea-empty' }, tr('picker.loading'))
                  : mention.entries.length === 0
                    ? h('p', { className: 'drea-empty' }, tr('mention.empty'))
                    : h(
                        'div',
                        { className: 'drea-mention-list' },
                        ...mention.entries.map(entry =>
                          h(
                            'button',
                            {
                              key: entry.path,
                              type: 'button',
                              className: 'drea-mention-item',
                              onMouseDown: (event: { preventDefault: () => void }) => {
                                event.preventDefault()
                                insertMention(entry.path)
                              },
                            },
                            h('span', { className: 'drea-picker-name' }, entry.name),
                            h('span', { className: 'drea-hint' }, entry.path),
                          ),
                        ),
                      ),
              )
            : slashOpen
            ? h(
                'div',
                { className: 'drea-slash' },
                ...slashItems.map(item =>
                  h(
                    'button',
                    {
                      key: item.id,
                      type: 'button',
                      className: 'drea-slash-item',
                      onMouseDown: (event: { preventDefault: () => void }) => {
                        event.preventDefault()
                        item.apply()
                      },
                    },
                    h('span', { className: 'drea-slash-label' }, item.label),
                    h('span', { className: 'drea-slash-desc' }, item.desc),
                  ),
                ),
              )
            : null,
          h('textarea', {
            className: 'drea-composer-input',
            value: input,
            rows: 2,
            placeholder: tr('chat.placeholder'),
            onChange: (event: InputEvent) => setInput(event.target.value),
            onKeyDown: (event: KeyEvent) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            },
          }),
          h(
            'div',
            { className: 'drea-composer-bar' },
            h(
              'div',
              { className: 'drea-composer-hint' },
              sending
                ? stopping
                  ? tr('chat.stopping')
                  : tr('chat.thinking')
                : busy
                  ? tr('analyze.running')
                  : null,
            ),
            h(
              'div',
              { className: 'drea-composer-actions' },
              active
                ? h('button', { type: 'button', className: 'drea-btn', onClick: stop }, tr('analyze.cancel'))
                : h(
                    'button',
                    {
                      type: 'button',
                      className: 'drea-btn drea-btn-primary drea-send',
                      onClick: () => void send(),
                      disabled: input.trim() === '' || busy || stopping,
                    },
                    tr('chat.send'),
                  ),
            ),
          ),
        ),
      )

    // Running children float to the top; a failed list keeps its last snapshot.
    const subagentRows: SubagentView[] = subagents === null ? [] : sortSubagents(subagents.subagents)
    const runningSubagents = subagentRows.filter(row => row.status === 'running').length

    // The stats page keeps the run accounting, tool trace and record detail.
    const statsPanel = h(
      'div',
      {
        className: `drea-panel drea-stats-panel is-${view}`,
        ref: (node: HTMLElement | null) => {
          panelRef.current = node
        },
      },
      h(
        'div',
        { className: 'drea-rail-head' },
        h('span', { className: 'drea-rail-title' }, tr('stats.title')),
        h(
          Pill,
          {
            tone: props.status?.mcp.connected === true ? 'ok' : props.status === null ? 'idle' : 'warn',
            label:
              props.status?.mcp.connected === true
                ? tr('status.tools', { count: props.status.mcp.toolCount })
                : tr('status.disconnected'),
          },
        ),
      ),
      runStats === null && trace.length === 0
        ? null
        : h(
            'div',
            { className: 'drea-runs' },
            h('div', { className: 'drea-run-head' }, tr('run.title')),
            runStats === null
              ? null
              : h(
                  'div',
                  { className: 'drea-run-stats' },
                  `${runStats.turns} ${tr('run.turns')} · ${runStats.steps} ${tr('run.steps')} · ` +
                    `${runStats.tokensPerSecond} tok/s · ${formatTokens(
                      runStats.inputTokens + runStats.cacheReadTokens + runStats.outputTokens,
                    )} tok · ${tr('run.cache')} ${cachePercent(runStats)}%` +
                    (runStats.contextPercent === null ? '' : ` · ${runStats.contextPercent}%`),
                ),
            trace.length === 0
              ? null
              : h(
                  'div',
                  { className: 'drea-run-trace' },
                  ...trace.slice(-6).map(item =>
                    h(
                      'div',
                      { key: item.callId, className: 'drea-run-tool' },
                      h(
                        'div',
                        { className: 'drea-run-tool-head' },
                        h('span', { className: 'drea-run-tool-name' }, item.name),
                        h(
                          'span',
                          { className: 'drea-hint' },
                          item.ok === undefined ? tr('run.running') : item.ok ? 'ok' : 'error',
                        ),
                      ),
                      h(
                        'div',
                        { className: 'drea-run-tool-text' },
                        presentToolCall(item.name, item.arguments ?? '').summary,
                      ),
                    ),
                  ),
                ),
          ),
      h(
        'div',
        { className: 'drea-records' },
        h(
          'div',
          { className: 'drea-record-head' },
          h('span', { className: 'drea-record-title' }, tr('record.title')),
          h('span', { className: 'drea-hint' }, `${records.length}`),
        ),
        records.length === 0
          ? h('p', { className: 'drea-empty' }, tr('record.empty'))
          : h(
              'div',
              { className: 'drea-record-list', role: 'list' },
              ...records.map((record, index) =>
                h(
                  'button',
                  {
                    key: record.id,
                    type: 'button',
                    role: 'listitem',
                    className: record.id === recordId ? 'drea-record-item is-active' : 'drea-record-item',
                    onClick: () => setRecordId(record.id),
                  },
                  h('span', { className: 'drea-record-index' }, `${index + 1}`),
                  h(
                    'span',
                    { className: 'drea-record-label' },
                    record.kind === 'tool'
                      ? `${tr('record.tool')} ${record.name ?? ''}`
                      : record.kind === 'user'
                        ? tr('record.user')
                        : tr('record.assistant'),
                  ),
                  h('span', { className: 'drea-record-summary' }, record.summary),
                ),
              ),
            ),
        selectedRecord === null
          ? null
          : h(
              'div',
              { className: 'drea-record-detail' },
              h(
                'div',
                { className: 'drea-record-detail-head' },
                h(
                  'span',
                  { className: 'drea-record-detail-title' },
                  selectedRecord.kind === 'tool'
                    ? `${tr('record.tool')} ${selectedRecord.name ?? ''}`
                    : selectedRecord.kind === 'user'
                      ? tr('record.user')
                      : tr('record.assistant'),
                ),
              ),
              selectedRecord.kind === 'tool'
                ? [
                    h('div', { key: 'input', className: 'drea-record-section-label' }, tr('record.input')),
                    h('pre', { key: 'input-body', className: 'drea-record-pre' }, selectedRecord.input ?? ''),
                    h('div', { key: 'output', className: 'drea-record-section-label' }, tr('record.output')),
                    h(
                      'pre',
                      { key: 'output-body', className: 'drea-record-pre', 'data-error': selectedRecord.ok === false || undefined },
                      selectedRecord.output ?? tr('record.running'),
                    ),
                  ]
                : h('pre', { className: 'drea-record-pre' }, selectedRecord.text),
            ),
      ),
      h(
        'aside',
        { className: 'drea-subagents', 'aria-label': tr('subagent.title') },
        h(
          'div',
          { className: 'drea-subagent-head' },
          h('span', { className: 'drea-subagent-title' }, tr('subagent.title')),
          h('span', { className: 'drea-hint' }, `${runningSubagents}/${subagents?.maxParallel ?? 3} ${tr('subagent.running')}`),
        ),
        h(
          'p',
          { className: 'drea-hint drea-subagent-policy' },
          tr('subagent.policy', {
            depth: subagents?.maxDepth ?? 1,
            parallel: subagents?.maxParallel ?? 3,
          }),
        ),
        subagents !== null && !subagents.supported
          ? h(
              'p',
              { className: 'drea-empty' },
              `${tr('subagent.unsupported')}${subagents.reason === undefined ? '' : ` · ${subagents.reason}`}`,
            )
          : subagentRows.length === 0
            ? h('p', { className: 'drea-empty' }, tr('subagent.empty'))
            : h(
                'div',
                { className: 'drea-subagent-list', role: 'list' },
                ...subagentRows.map(row =>
                  h(
                    'div',
                    {
                      key: row.id,
                      role: 'listitem',
                      className: `drea-subagent-item is-${row.status}`,
                    },
                    h(
                      'div',
                      { className: 'drea-subagent-item-head' },
                      h('span', { className: 'drea-subagent-dot', title: tr(`subagent.states.${row.status}`) }),
                      h('span', { className: 'drea-subagent-name' }, row.name),
                      h('span', { className: 'drea-hint' }, `${tr('subagent.depth')} ${row.depth}`),
                    ),
                    row.description === undefined || row.description === ''
                      ? null
                      : h('div', { className: 'drea-subagent-desc' }, row.description),
                    h(
                      'div',
                      { className: 'drea-subagent-meta' },
                      h('span', { className: 'drea-subagent-state' }, tr(`subagent.states.${row.status}`)),
                      row.status === 'running'
                        ? h(
                            'button',
                            {
                              type: 'button',
                              className: 'drea-btn drea-btn-quiet drea-subagent-close',
                              disabled: closingSubagent !== '',
                              onClick: () => void closeSubagent(row.id),
                            },
                            closingSubagent === row.id ? tr('subagent.closing') : tr('subagent.close'),
                          )
                        : null,
                    ),
                  ),
                ),
              ),
      ),
    )

    const statsLine =
      runStats === null
        ? tr('run.empty')
        : `${runStats.turns} ${tr('run.turns')} · ${runStats.steps} ${tr('run.steps')} · ` +
          `${runStats.tokensPerSecond} tok/s · ${formatTokens(
            runStats.inputTokens + runStats.cacheReadTokens + runStats.outputTokens,
          )} tok · ${tr('run.cache')} ${cachePercent(runStats)}%` +
          (runStats.contextPercent === null ? '' : ` · ${runStats.contextPercent}%`)

    // Analysis controls belong to the conversation page (the original design):
    // the trajectory and stats pages never repeat the target form.
    const analysisControls = h(
      'div',
      { className: 'drea-controls' },
      h(
        'div',
        { className: 'drea-controls-head' },
        h('span', { className: 'drea-controls-title' }, tr('analyze.settings')),
      ),
      h(
        'div',
        { className: 'drea-field' },
        h('label', { className: 'drea-label' }, tr('analyze.target')),
        h(
          'div',
          { className: 'drea-row' },
          h('input', {
            className: 'drea-input',
            value: target,
            placeholder: tr('analyze.targetPlaceholder'),
            onChange: (event: InputEvent) => setTarget(event.target.value),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'drea-btn',
              onClick: () => void openPicker(target.trim() === '' ? '' : target.trim()),
            },
            tr('analyze.browse'),
          ),
        ),
      ),
      h(
        'div',
        { className: 'drea-fields' },
        h(
          'div',
          { className: 'drea-field' },
          h('label', { className: 'drea-label' }, tr('analyze.operation')),
          h(
            'select',
            {
              className: 'drea-select',
              value: kind,
              onChange: (event: InputEvent) => setKind(event.target.value as JobKind),
            },
            ...JOB_KINDS.map(value => h('option', { key: value, value }, kindLabel(value))),
          ),
        ),
        needsSelector
          ? h(
              'div',
              { className: 'drea-field' },
              h('label', { className: 'drea-label' }, tr('analyze.selector')),
              h('input', {
                className: 'drea-input',
                value: selector,
                placeholder: tr('analyze.selectorPlaceholder'),
                onChange: (event: InputEvent) => setSelector(event.target.value),
              }),
            )
          : null,
        h(
          'div',
          { className: 'drea-field' },
          h('label', { className: 'drea-label' }, tr('analyze.provider')),
          h(
            'select',
            {
              className: 'drea-select',
              value: provider,
              onChange: (event: InputEvent) => setProvider(event.target.value as EngineOption),
            },
            ...ENGINE_OPTIONS.map(value =>
              h(
                'option',
                { key: value, value },
                value === 'auto' ? tr('analyze.engineAuto') : value.toUpperCase(),
              ),
            ),
          ),
        ),
      ),
      h('p', { className: 'drea-hint drea-controls-foot' }, tr('rail.foot')),
      h(
        'div',
        { className: 'drea-controls-actions drea-controls-run' },
        h(
          'button',
          {
            type: 'button',
            className: 'drea-btn drea-btn-primary drea-run',
            onClick: () => {
              const request = requestFromFields()
              if (request === null) return
              void send(
                composeAnalysisMessage(request, {
                  template: tr('analyze.analysisPrompt'),
                  kind: kindLabel(request.kind),
                  provider:
                    provider === 'auto' ? tr('analyze.providerAuto') : provider,
                  noSelector: tr('analyze.noSelector'),
                }),
              )
            },
            disabled: busy || sending || stopping,
          },
          busy || sending ? tr('analyze.running') : tr('analyze.run'),
        ),
        job === null
          ? null
          : h(
              'span',
              { className: 'drea-hint' },
              `${kindLabel(job.kind)} · ${tr(`analyze.states.${job.state}`)}`,
            ),
      ),
    )

    // Only the live run summary stays under the composer; the run control is a
    // compact button in the right rail, and clear history is not offered in chat.
    const analysisActions = h(
      'div',
      { className: 'drea-run-footer' },
      h('span', { className: 'drea-run-summary' }, statsLine),
    )

    // Only the trajectory tab needs this model; other tabs skip the O(T) build
    // and reuse the empty view. Memoizing keeps a streaming delta from
    // rebuilding the whole transcript on every character.
    const trajectory = React.useMemo(() => {
      if (view !== 'trajectory') return EMPTY_TRAJECTORY
      const lastTurn = turns[turns.length - 1]
      const pendingUser = sending && lastTurn?.role === 'user' ? lastTurn.text : ''
      const storedTurns = pendingUser === '' ? turns : turns.slice(0, -1)
      const stored = storedTurns.length === 0 ? EMPTY_TRAJECTORY : buildTrajectory(storedTurns)
      return pendingUser === ''
        ? stored
        : withLiveRound(stored, {
            user: pendingUser,
            at: liveStartedAt === 0 ? Date.now() : liveStartedAt,
            text: live,
            durationMs:
              liveStartedAt === 0 ? null : Math.max(0, (clock === 0 ? Date.now() : clock) - liveStartedAt),
            tools: trace,
            context: runContext,
            activity,
            steps: runStats?.steps ?? 0,
          })
    }, [view, turns, sending, liveStartedAt, clock, live, trace, runContext, activity, runStats])
    const trajectoryPanel = h(
      'div',
      {
        className: `drea-panel drea-traj is-${view}`,
        ref: (node: HTMLElement | null) => {
          panelRef.current = node
        },
      },
      h(
        'div',
        { className: 'drea-traj-head' },
        h('span', { className: 'drea-traj-title' }, tr('traj.title')),
        h(
          'span',
          { className: 'drea-hint' },
          `${tr('traj.duration')} ${formatElapsed(trajectory.durationMs)} · ${trajectory.turns} ${tr('run.turns')} · ` +
            `${trajectory.calls} ${tr('traj.calls')} · ${trajectory.steps} ${tr('traj.subcalls')}`,
        ),
      ),
      trajectory.rounds.length === 0
        ? h('p', { className: 'drea-empty' }, tr('traj.empty'))
        : [
            h(
              'div',
              { key: 'axis', className: 'drea-traj-axis', role: 'img', 'aria-label': tr('traj.title') },
              ...trajectory.rounds.map(round =>
                h(
                  'span',
                  {
                    key: `seg-${round.index}`,
                    className: round.durationMs === null ? 'drea-traj-seg is-est' : 'drea-traj-seg',
                    style: { width: `${round.widthPct}%` },
                    title: tr('traj.round', { index: round.index }),
                  },
                  tr('traj.round', { index: round.index }),
                ),
              ),
            ),
            h(
              'div',
              { key: 'rounds', className: 'drea-traj-rounds' },
              ...trajectory.rounds.map(round =>
                h(
                  'article',
                  { key: `round-${round.index}`, className: 'drea-traj-round' },
                  h(
                    'div',
                    { className: 'drea-traj-round-head' },
                    h('span', { className: 'drea-traj-round-title' }, tr('traj.round', { index: round.index })),
                    round.durationMs === null
                      ? null
                      : h('span', { className: 'drea-hint' }, formatDuration(round.durationMs)),
                  ),
                  h(
                    'div',
                    { className: 'drea-traj-row is-system' },
                    h('span', { className: 'drea-traj-tag' }, tr('traj.system')),
                    h('span', { className: 'drea-traj-text' }, tr('traj.systemText')),
                  ),
                  h(
                    'div',
                    { className: 'drea-traj-row is-user' },
                    h('span', { className: 'drea-traj-tag' }, tr('traj.user')),
                    h('span', { className: 'drea-traj-text' }, oneLine(round.user, 160)),
                  ),
                  round.context.length === 0
                    ? null
                    : h(
                        'div',
                        { className: 'drea-traj-row is-context' },
                        h('span', { className: 'drea-traj-tag' }, tr('traj.context')),
                        h(
                          'span',
                          { className: 'drea-traj-text' },
                          round.context
                            .map(item => (item.detail === undefined ? item.label : `${item.label} ${item.detail}`))
                            .join(' · '),
                        ),
                      ),
                  ...round.activity
                    .filter(item => item.kind === 'thinking')
                    .map((item, index) =>
                      h(
                        'div',
                        { key: `think-${round.index}-${index}`, className: 'drea-traj-row is-thinking' },
                        h('span', { className: 'drea-traj-tag' }, tr('chat.thinkingLabel')),
                        h('span', { className: 'drea-traj-text', title: item.text }, oneLine(item.text, 240)),
                      ),
                    ),
                  ...round.tools.map(tool => {
                    const presented = presentToolCall(tool.name, tool.arguments)
                    return h(
                      'div',
                      { key: `tool-${round.index}-${tool.callId}`, className: 'drea-traj-row is-tool' },
                      h('span', { className: 'drea-traj-tag' }, tr('traj.tool')),
                      h(
                        'span',
                        { className: 'drea-traj-text', title: tool.arguments },
                        oneLine(`${presented.label} · ${presented.summary}`, 200),
                      ),
                      h(
                        'span',
                        { className: tool.ok === false ? 'drea-hint is-err' : 'drea-hint' },
                        tool.ok === undefined ? tr('run.running') : tool.ok ? 'ok' : 'error',
                      ),
                    )
                  }),
                  h(
                    'div',
                    { className: 'drea-traj-row is-assistant' },
                    h('span', { className: 'drea-traj-tag' }, tr('traj.assistant')),
                    h('span', { className: 'drea-traj-text' }, roundPreview(round, { running: tr('run.running'), empty: tr('chat.noReply') }, 160)),
                  ),
                ),
              ),
            ),
          ],
    )

    const viewTabs: Array<{ id: 'chat' | 'trajectory' | 'stats'; label: string }> = [
      { id: 'chat', label: tr('view.chat') },
      { id: 'trajectory', label: tr('view.trajectory') },
      { id: 'stats', label: tr('view.stats') },
    ]
    const thread = h(
      'section',
      { className: `drea-thread is-view-${view}` },
      dropActive
        ? h(
            'div',
            { className: 'drea-drop-overlay', role: 'status' },
            h('div', { className: 'drea-drop-card' },
              h('div', { className: 'drea-drop-icon' }, '⤓'),
              h('div', { className: 'drea-drop-title' }, tr('drop.title')),
              h('div', { className: 'drea-drop-hint' }, tr('drop.hint', { size: formatBytes(MAX_DROP_FILE_BYTES) })),
            ),
          )
        : null,
      h(
        'div',
        { className: 'drea-view-tabs', role: 'tablist' },
        ...viewTabs.map(tab =>
          h(
            'button',
            {
              key: tab.id,
              type: 'button',
              role: 'tab',
              'aria-selected': view === tab.id,
              className: view === tab.id ? 'drea-view-tab is-active' : 'drea-view-tab',
              onClick: () => setView(tab.id),
            },
            tab.label,
          ),
        ),
      ),
      showsComposer(view)
        ? h(
            'div',
            { key: 'chat', className: 'drea-chat-stack' },
            h(
              'div',
              { className: 'drea-chat-main' },
              chatScroll,
              noticeBanner,
              errorBanner,
              composer,
              analysisActions,
            ),
            analysisControls,
          )
        : view === 'trajectory'
          ? trajectoryPanel
          : statsPanel,
    )

    const workspaceDrawer = props.workspaceOpen
      ? h(
          React.Fragment,
          null,
          h('div', { className: 'drea-drawer-mask', onClick: props.onWorkspaceClose }),
          h(
            'aside',
            { className: 'drea-ws-drawer', role: 'dialog', 'aria-label': tr('workspace.title') },
            h(
              'div',
              { className: 'drea-ws-head' },
              h('span', { className: 'drea-ws-title' }, tr('workspace.title')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-ws-new',
                  title: tr('workspace.pickFolder'),
                  onClick: () => void chooseWorkspace(),
                },
                '＋',
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-ws-close',
                  title: tr('picker.close'),
                  onClick: props.onWorkspaceClose,
                },
                '×',
              ),
            ),
            h(
              'div',
              { className: 'drea-ws-body' },
              h(
                'div',
                { className: 'drea-ws-workspace' },
                h('span', { className: 'drea-ws-workspace-label' }, tr('workspace.current')),
                h(
                  'div',
                  { className: 'drea-ws-workspace-value' },
                  workspace === '' ? tr('workspace.ungrouped') : workspaceNameOf(workspace),
                ),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-ws-newchat',
                  onClick: () => void newConversation(),
                  disabled: sending || busy || stopping,
                },
                `＋ ${tr('workspace.newChat')}`,
              ),
              h(
                'div',
                { className: 'drea-ws-search' },
                h('input', {
                  className: 'drea-input',
                  value: search,
                  placeholder: tr('search.placeholder'),
                  onChange: (event: InputEvent) => setSearch(event.target.value),
                }),
              ),
              search.trim() === ''
                ? null
                : h(
                    'div',
                    { className: 'drea-search-results' },
                    searching ? h('p', { className: 'drea-empty' }, tr('search.searching')) : null,
                    chatHits.length === 0 && !searching
                      ? h('p', { className: 'drea-empty' }, tr('search.empty'))
                      : chatHits.map(hit =>
                          h(
                            'button',
                            {
                              key: `${hit.conversationId}-${hit.at}-${hit.role}`,
                              type: 'button',
                              className: 'drea-search-hit',
                              onClick: () => void switchConversation(hit.conversationId),
                            },
                            h('span', { className: 'drea-search-title' }, hit.title),
                            h('span', { className: 'drea-hint' }, `${hit.workspaceName} · ${hit.role}`),
                            h('span', { className: 'drea-search-snippet' }, hit.snippet),
                          ),
                        ),
                  ),
              h('div', { className: 'drea-ws-sep', role: 'separator' }),
              groups.length === 0
                ? h('p', { className: 'drea-empty' }, tr('workspace.empty'))
                : h(
                    'div',
                    { className: 'drea-ws-groups' },
                    ...groups.map(group =>
                      h(
                        'div',
                        { className: 'drea-ws-group', key: group.workspace },
                        h(
                          'div',
                          { className: 'drea-ws-group-title-row' },
                          h(
                            'div',
                            {
                              className: 'drea-ws-group-title',
                              title: group.workspace,
                              onContextMenu: (event: MouseEvent) => {
                                event.preventDefault()
                                setMenu({
                                  kind: 'workspace',
                                  path: group.workspace,
                                  name: group.name,
                                  x: event.clientX,
                                  y: event.clientY,
                                })
                              },
                            },
                            `📁 ${group.name}`,
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'drea-ws-group-new',
                              title: tr('workspace.newChatHere'),
                              'aria-label': `${tr('workspace.newChatHere')}: ${group.name}`,
                              onClick: () => void newConversation(group.workspace),
                              disabled: sending || busy || stopping,
                            },
                            '＋',
                          ),
                        ),
                        ...group.items.map(item =>
                          h(
                            'button',
                            {
                              key: item.id,
                              type: 'button',
                              className: [
                                item.id === conversationId ? 'drea-ws-item is-active' : 'drea-ws-item',
                                item.archived ? 'is-archived' : '',
                              ].filter(Boolean).join(' '),
                              onClick: () => void switchConversation(item.id),
                              onContextMenu: (event: MouseEvent) => {
                                event.preventDefault()
                                setMenu({
                                  kind: 'conversation',
                                  id: item.id,
                                  title: item.title,
                                  pinned: item.pinned,
                                  archived: item.archived,
                                  x: event.clientX,
                                  y: event.clientY,
                                })
                              },
                            },
                            h(
                              'span',
                              { className: 'drea-ws-item-title' },
                              `${item.pinned ? '📌 ' : ''}${item.archived ? '🗄 ' : ''}${item.title}`,
                            ),
                            h('span', { className: 'drea-hint' }, `${item.turnCount}`),
                          ),
                        ),
                      ),
                    ),
                  ),
            ),
          ),
        )
      : null

    const contextMenu =
      menu === null
        ? null
        : h(
            React.Fragment,
            null,
            h('div', { className: 'drea-menu-mask', onMouseDown: () => setMenu(null) }),
            h(
              'div',
              {
                className: 'drea-menu',
                style: { left: menu.x, top: menu.y },
                role: 'menu',
              },
              menu.kind === 'workspace'
                ? [
                    h(
                      'button',
                      {
                        key: 'rename',
                        type: 'button',
                        className: 'drea-menu-item',
                        onClick: () => {
                          setDialog({ kind: 'rename-workspace', path: menu.path, value: menu.name })
                          setMenu(null)
                        },
                      },
                      tr('menu.rename'),
                    ),
                    h(
                      'button',
                      {
                        key: 'delete',
                        type: 'button',
                        className: 'drea-menu-item is-danger',
                        onClick: () => {
                          setDialog({ kind: 'delete-workspace', path: menu.path, name: menu.name })
                          setMenu(null)
                        },
                      },
                      tr('menu.deleteWorkspace'),
                    ),
                  ]
                : [
                    h(
                      'button',
                      {
                        key: 'pin',
                        type: 'button',
                        className: 'drea-menu-item',
                        onClick: () => void patchConversation(menu.id, { pinned: !menu.pinned }),
                      },
                      menu.pinned ? tr('menu.unpin') : tr('menu.pin'),
                    ),
                    h(
                      'button',
                      {
                        key: 'rename',
                        type: 'button',
                        className: 'drea-menu-item',
                        onClick: () => {
                          setDialog({ kind: 'rename-conversation', id: menu.id, value: menu.title })
                          setMenu(null)
                        },
                      },
                      tr('menu.rename'),
                    ),
                    h(
                      'button',
                      {
                        key: 'archive',
                        type: 'button',
                        className: 'drea-menu-item',
                        onClick: () => void patchConversation(menu.id, { archived: !menu.archived }),
                      },
                      menu.archived ? tr('menu.unarchive') : tr('menu.archive'),
                    ),
                    h(
                      'button',
                      {
                        key: 'delete',
                        type: 'button',
                        className: 'drea-menu-item is-danger',
                        onClick: () => {
                          setDialog({ kind: 'delete-conversation', id: menu.id, title: menu.title })
                          setMenu(null)
                        },
                      },
                      tr('menu.deleteConversation'),
                    ),
                  ],
            ),
          )

    const dialogModal =
      dialog === null
        ? null
        : h(
            'div',
            { className: 'drea-modal-mask' },
            h(
              'div',
              { className: 'drea-modal drea-confirm' },
              h(
                'div',
                { className: 'drea-modal-head' },
                h(
                  'h3',
                  { className: 'drea-modal-title' },
                  dialog.kind === 'rename-workspace'
                    ? tr('menu.renameWorkspace')
                    : dialog.kind === 'rename-conversation'
                      ? tr('menu.renameConversation')
                      : tr('menu.confirmDelete'),
                ),
                h('button', { type: 'button', className: 'drea-btn', onClick: () => setDialog(null) }, tr('picker.close')),
              ),
              dialog.kind === 'rename-workspace' || dialog.kind === 'rename-conversation'
                ? h('input', {
                    className: 'drea-input',
                    autoFocus: true,
                    value: dialog.value,
                    onChange: (event: InputEvent) =>
                      setDialog({ ...dialog, value: event.target.value }),
                    onKeyDown: (event: KeyboardEvent) => {
                      if (event.key !== 'Enter' || dialog.value.trim() === '') return
                      if (dialog.kind === 'rename-workspace') void renameWorkspaceTo(dialog.path, dialog.value)
                      else void patchConversation(dialog.id, { title: dialog.value })
                    },
                  })
                : h(
                    'p',
                    { className: 'drea-hint' },
                    dialog.kind === 'delete-workspace'
                      ? tr('menu.deleteWorkspaceHint', { name: dialog.name })
                      : tr('menu.deleteConversationHint', { title: dialog.title }),
                  ),
              h(
                'div',
                { className: 'drea-toolbar drea-confirm-actions' },
                h('button', { type: 'button', className: 'drea-btn', onClick: () => setDialog(null) }, tr('menu.cancel')),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'drea-btn drea-btn-primary',
                    onClick: () => {
                      if (dialog.kind === 'rename-workspace') void renameWorkspaceTo(dialog.path, dialog.value)
                      else if (dialog.kind === 'rename-conversation') void patchConversation(dialog.id, { title: dialog.value })
                      else if (dialog.kind === 'delete-workspace') void removeWorkspaceAt(dialog.path)
                      else void removeConversation(dialog.id)
                    },
                  },
                  dialog.kind === 'rename-workspace' || dialog.kind === 'rename-conversation'
                    ? tr('menu.save')
                    : tr('menu.delete'),
                ),
              ),
            ),
          )

    return h(
      'div',
      { className: 'drea-chat-page' },
      h('div', { className: 'drea-chat-body' }, thread),
      workspaceDrawer,
      contextMenu,
      dialogModal,
      picker === null ? null : h(FilePicker, { state: picker, onBrowse: browse, onClose: () => {
        setPicker(null)
        setPickerMode('target')
      }, onPick: (path: string) => {
        if (pickerMode === 'mention') insertMention(path)
        else setTarget(path)
        setPicker(null)
        setPickerMode('target')
      } }),
    )
  }

  /** One transcript row: user bubble or assistant answer with its planned ops. */
  /** Assistant answer rendered as a compact Markdown surface (Harness parity). */
  function MarkdownBody(props: { text: string }): ReactElement | null {
    const blocks = markdownBlocks(props.text)
    if (blocks.length === 0) return null
    return h(
      React.Fragment,
      null,
      ...blocks.map((block, index) => renderMarkdownBlock(block, `md-${String(index)}`)),
    )
  }

  function renderMarkdownBlock(block: MarkdownBlock, key: string): ReactNode {
    switch (block.kind) {
      case 'paragraph': {
        const lines = block.text.split('\n')
        return h(
          'p',
          { key },
          ...lines.flatMap((line, index) => [
            ...(index === 0 ? [] : [h('br', { key: `br-${String(index)}` })]),
            ...inlineNodes(parseInline(line), `${key}-${String(index)}`),
          ]),
        )
      }
      case 'heading':
        return h(
          block.level <= 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4',
          { key, className: 'drea-md-heading' },
          ...inlineNodes(parseInline(block.text), key),
        )
      case 'list':
        return h(
          block.ordered ? 'ol' : 'ul',
          { key, className: 'drea-md-list' },
          ...block.items.map((item, index) =>
            h('li', { key: `${key}-${String(index)}` }, ...inlineNodes(parseInline(item), `${key}-${String(index)}`)),
          ),
        )
      case 'quote':
        return h(
          'blockquote',
          { key, className: 'drea-md-quote' },
          ...inlineNodes(parseInline(block.text), key),
        )
      case 'code':
        return h(
          'pre',
          { key, className: 'drea-md-code' },
          block.language === '' ? null : h('span', { className: 'drea-md-lang' }, block.language),
          h('code', null, block.text),
        )
      case 'rule':
        return h('hr', { key, className: 'drea-md-rule' })
      default:
        return null
    }
  }

  function inlineNodes(tokens: InlineToken[], key: string): ReactNode[] {
    return tokens.map((token, index) => {
      const tokenKey = `${key}-${String(index)}`
      switch (token.type) {
        case 'strong':
          return h('strong', { key: tokenKey }, token.text)
        case 'em':
          return h('em', { key: tokenKey }, token.text)
        case 'code':
          return h('code', { key: tokenKey, className: 'drea-md-inline' }, token.text)
        case 'link':
          return h(
            'a',
            { key: tokenKey, href: token.href, target: '_blank', rel: 'noreferrer noopener' },
            token.text,
          )
        default:
          return token.text
      }
    })
  }

  /**
   * One transcript row.
   *
   * Assistant rows borrow the Harness step-summary shape: a collapsed
   * "Finished in …" disclosure above the answer replays context, reasoning and
   * tool calls. It opens automatically while the turn streams and collapses
   * when the turn settles.
   */
  function TurnRow(props: {
    turn: StoredTurn
    streamed: boolean
    running?: boolean
    activity?: ActivityItem[]
    elapsedMs?: number
  }): ReactElement {
    const isUser = props.turn.role === 'user'
    const ops = props.turn.ops ?? []
    const duration = props.turn.stats?.durationMs ?? props.elapsedMs
    const items = isUser
      ? []
      : upgradeActivity(
          props.activity ?? props.turn.activity ?? activityFromTurn(props.turn.context, props.turn.trace),
          props.turn.trace,
        )
    return h(
      'div',
      { className: isUser ? 'drea-turn is-user' : 'drea-turn' },
      h(
        'div',
        { className: 'drea-turn-role' },
        h('span', null, isUser ? tr('chat.you') : tr('chat.assistant')),
        props.streamed ? h('span', { className: 'drea-caret' }, '▍') : null,
      ),
      items.length === 0
        ? null
        : h(ActivityBlock, {
            items,
            running: props.running === true,
            elapsedMs: duration,
          }),
      h(
        'div',
        { className: 'drea-turn-text' },
        isUser ? props.turn.text : h(MarkdownBody, { text: props.turn.text }),
      ),
      ops.length === 0
        ? null
        : h(
            'div',
            { className: 'drea-op-chips' },
            ...ops.map((op, index) =>
              h(
                'span',
                { className: 'drea-op-chip', key: `${op.kind}-${index}` },
                `${tr(`analyze.kinds.${op.kind}`)}${op.target === undefined ? '' : ` · ${op.target}`}`,
              ),
            ),
          ),
      isUser || props.streamed || items.length > 0 || duration === undefined
        ? null
        : h('div', { className: 'drea-turn-foot' }, tr('chat.doneWithTime', { duration: formatElapsed(duration) })),
    )
  }

  // Stable component identity: TurnRow is created once with the workbench, so
  // memoization skips re-rendering historical rows while the live answer streams.
  const MemoTurnRow = typeof React.memo === 'function' ? React.memo(TurnRow) : TurnRow

  /** Collapsible agent-process group; rows themselves expand on click. */
  function ActivityBlock(props: {
    items: ActivityItem[]
    running: boolean
    elapsedMs?: number
  }): ReactElement {
    const [open, setOpen] = React.useState(props.running)
    const wasRunning = React.useRef(props.running)
    React.useEffect(() => {
      if (props.running) setOpen(true)
      else if (wasRunning.current) setOpen(false)
      wasRunning.current = props.running
    }, [props.running])
    const counts = { context: 0, thinking: 0, tool: 0 }
    for (const item of props.items) counts[item.kind] += 1
    const kindParts: string[] = []
    if (counts.context > 0) kindParts.push(`${tr('traj.context')} ${counts.context}`)
    if (counts.thinking > 0) kindParts.push(`${tr('chat.thinkingLabel')} ${counts.thinking}`)
    if (counts.tool > 0) kindParts.push(`${tr('traj.tool')} ${counts.tool}`)
    const hint = [
      tr('chat.activityCount', { count: props.items.length }),
      kindParts.join(' · '),
      props.running && props.elapsedMs !== undefined
        ? tr('chat.elapsed', { duration: formatElapsed(props.elapsedMs) })
        : '',
    ].filter(part => part !== '').join(' · ')
    const title = props.running
      ? tr('chat.activityRunning')
      : props.elapsedMs === undefined
        ? tr('chat.activityDone')
        : tr('chat.doneWithTime', { duration: formatElapsed(props.elapsedMs) })
    return h(
      'div',
      { className: props.running ? 'drea-act-group is-running' : 'drea-act-group' },
      h(
        'button',
        {
          type: 'button',
          className: 'drea-act-group-head',
          'aria-expanded': open,
          title: open ? tr('chat.activityCollapse') : tr('chat.activityExpand'),
          onClick: () => setOpen(value => !value),
        },
        h('span', { className: 'drea-act-group-chevron' }, open ? '▾' : '▸'),
        h('span', { className: 'drea-act-group-title' }, title),
        h('span', { className: 'drea-act-group-hint' }, hint),
      ),
      open
        ? h(
            'div',
            { className: 'drea-activity' },
            ...props.items.map(item => h(ActivityRow, { key: item.id, item })),
          )
        : null,
    )
  }

  /**
   * One activity row: a single-line summary, expandable only to that action's
   * own body. Cross-turn records stay on the trajectory/records pages.
   */
  function ActivityRow(props: { item: ActivityItem }): ReactElement {
    const [open, setOpen] = React.useState(false)
    const item = props.item
    const label =
      item.kind === 'context'
        ? tr('traj.context')
        : item.kind === 'thinking'
          ? tr('chat.thinkingLabel')
          : item.label
    const summary =
      item.kind === 'thinking'
        ? item.state === 'running'
          ? thinkingTail(item.text, 180)
          : thinkingHead(item.text, 180)
        : item.kind === 'tool'
          ? oneLine(item.text, 200)
          : oneLine(item.text, 220)
    const segment = (labelKey: string, text: string, error: boolean): ReactElement[] => [
      h('div', { key: `${labelKey}-label`, className: 'drea-act-section' }, tr(labelKey)),
      h('pre', { key: `${labelKey}-body`, className: 'drea-act-detail', 'data-error': error || undefined }, text),
    ]
    const segments: ReactElement[] | null =
      item.kind === 'thinking'
        ? [h('pre', { key: 'thought', className: 'drea-act-detail' }, item.text)]
        : item.kind === 'tool'
          ? [
              ...(item.detail === undefined || item.detail === '' ? [] : segment('record.input', item.detail, false)),
              ...(item.output === undefined || item.output === ''
                ? []
                : segment('record.output', item.output, item.state === 'failed')),
            ]
          : null
    const body = segments !== null && segments.length > 0 ? segments : null
    const expandable = body !== null
    return h(
      'div',
      { className: `drea-act is-${item.kind} is-${item.state}` },
      h(
        'button',
        {
          type: 'button',
          className: 'drea-act-head',
          'aria-expanded': expandable ? open : undefined,
          title: item.kind === 'tool' && item.name !== undefined ? item.name : summary,
          onClick: expandable ? () => setOpen(value => !value) : undefined,
        },
        h('span', { className: 'drea-act-chevron' }, expandable ? (open ? '▾' : '▸') : ''),
        h('span', { className: 'drea-act-state', 'aria-hidden': true }),
        h('span', { className: 'drea-act-label' }, label),
        h('span', { className: 'drea-act-text' }, summary),
      ),
      open && expandable ? h('div', { className: 'drea-act-body' }, ...(body ?? [])) : null,
    )
  }

  /** Result body for the job started from the conversation. */
  function JobCard(props: { job: JobView; result: JobView['result']; onCancel: () => void }): ReactElement {
    return h(
      'div',
      { className: 'drea-jobcard' },
      h(
        'div',
        { className: 'drea-task-head' },
        h('span', {
          className: `drea-dot ${props.job.state === 'succeeded' ? 'ok' : props.job.state === 'failed' ? 'err' : 'warn'}`,
        }),
        h(
          'span',
          { className: 'drea-task-title' },
          `${tr(`analyze.kinds.${props.job.kind}`)} · ${tr(`analyze.states.${props.job.state}`)}`,
        ),
        props.job.target === undefined ? null : h('span', { className: 'drea-hint drea-jobcard-target' }, props.job.target),
        props.job.durationMs === undefined
          ? null
          : h('span', { className: 'drea-hint' }, tr('analyze.duration', { duration: formatDuration(props.job.durationMs) })),
        !isFinished(props.job)
          ? h('button', { type: 'button', className: 'drea-btn', onClick: props.onCancel }, tr('analyze.cancel'))
          : null,
      ),
      props.job.error !== undefined
        ? h('p', { className: 'drea-error' }, `${props.job.error.code}: ${props.job.error.message}`)
        : props.result === undefined
          ? h('p', { className: 'drea-empty' }, tr('analyze.running'))
          : h('pre', { className: 'drea-pre' }, props.result.text === '' ? tr('analyze.empty') : props.result.text),
      props.result?.truncated === true
        ? h('p', { className: 'drea-hint' }, tr('analyze.truncated', { chars: props.result.text.length }))
        : null,
    )
  }

  /** Read-only directory browser used to fill the target field. */
  function FilePicker(props: {
    state: { dir: string; view: DirView | null; drives: DriveListView | null; loading: boolean }
    onBrowse: (dir: string) => void
    onClose: () => void
    onPick: (path: string) => void
  }): ReactElement {
    const view = props.state.view
    const [rootsOpen, setRootsOpen] = React.useState(false)
    const roots = props.state.drives
    return h(
      'div',
      {
        className: 'drea-modal-mask',
        onClick: (event: { target: unknown; currentTarget: unknown }) => {
          if (event.target === event.currentTarget) props.onClose()
        },
      },
      h(
        'div',
        { className: 'drea-modal' },
        h(
          'div',
          { className: 'drea-modal-head' },
          h('h3', { className: 'drea-modal-title' }, tr('picker.title')),
          h('button', { type: 'button', className: 'drea-btn', onClick: props.onClose }, tr('picker.close')),
        ),
        h(
          'div',
          { className: 'drea-modal-path' },
          h(
            'div',
            { className: 'drea-path-box' },
            h('input', {
              className: 'drea-input',
              // Uncontrolled on purpose: the value is only read on Enter, so a
              // partially typed path does not fight the browsed directory.
              key: props.state.dir,
              defaultValue: props.state.dir,
              'aria-label': tr('picker.path'),
              onKeyDown: (event: { key: string; currentTarget: { value: string } }) => {
                if (event.key !== 'Enter') return
                const next = event.currentTarget.value.trim()
                if (next !== '') props.onBrowse(next)
              },
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'drea-btn drea-path-roots',
                title: tr('picker.switchRoot'),
                'aria-expanded': rootsOpen,
                onClick: () => setRootsOpen(open => !open),
                disabled: roots === null,
              },
              '⇅',
            ),
            rootsOpen && roots !== null
              ? h(
                  'div',
                  { className: 'drea-root-menu', role: 'menu' },
                  ...roots.drives.map(entry =>
                    h(
                      'button',
                      {
                        key: entry.path,
                        type: 'button',
                        className: 'drea-menu-item',
                        onClick: () => {
                          setRootsOpen(false)
                          props.onBrowse(entry.path)
                        },
                      },
                      entry.name,
                    ),
                  ),
                  roots.desktop === null
                    ? null
                    : h(
                        'button',
                        {
                          type: 'button',
                          className: 'drea-menu-item',
                          onClick: () => {
                            setRootsOpen(false)
                            props.onBrowse(roots.desktop?.path ?? '')
                          },
                        },
                        `🖥 ${roots.desktop.name}`,
                      ),
                )
              : null,
          ),
          view?.parent === null || view === null
            ? null
            : h(
                'button',
                { type: 'button', className: 'drea-btn', onClick: () => props.onBrowse(view.parent as string) },
                tr('picker.up'),
              ),
        ),
        props.state.loading
          ? h('p', { className: 'drea-empty' }, tr('picker.loading'))
          : view === null
            ? h('p', { className: 'drea-empty' }, tr('picker.empty'))
            : h(
                'div',
                { className: 'drea-picker-list' },
                ...view.entries.map(entry =>
                  h(
                    'button',
                    {
                      key: entry.path,
                      type: 'button',
                      className: entry.isDirectory ? 'drea-picker-row is-dir' : 'drea-picker-row',
                      onClick: () => (entry.isDirectory ? props.onBrowse(entry.path) : props.onPick(entry.path)),
                      onDoubleClick: () => (entry.isDirectory ? props.onBrowse(entry.path) : props.onPick(entry.path)),
                    },
                    h('span', { className: 'drea-picker-name' }, entry.isDirectory ? `📁 ${entry.name}` : entry.name),
                    entry.isDirectory ? null : h('span', { className: 'drea-hint' }, tr('picker.fileHint')),
                  ),
                ),
                view.entries.length === 0 ? h('p', { className: 'drea-empty' }, tr('picker.empty')) : null,
              ),
      ),
    )
  }

  /** Preferred thinking level for an advertised model: high when offered. */
  function preferredEffort(model: { reasoning?: { efforts: Array<{ id: string }>; defaultEffort?: string } } | undefined): string | undefined {
    const reasoning = model?.reasoning
    if (reasoning === undefined || reasoning.efforts.length === 0) return undefined
    if (reasoning.efforts.some(effort => effort.id === 'high')) return 'high'
    return reasoning.defaultEffort ?? reasoning.efforts.find(effort => effort.id !== 'off')?.id
      ?? reasoning.efforts[0]?.id
  }

  /** Model assistant tab: pick the provider/model route used by the chat. */
  function ModelPanel(props: {
    catalog: ModelCatalogView | null
    current: ModelChoice | null
    onChange: (choice: ModelChoice | null) => void
  }): ReactElement {
    const providers = props.catalog?.providers ?? []
    const initial = props.current ?? props.catalog?.current ?? { provider: '', model: '' }
    const [draft, setDraft] = React.useState<ModelChoice>(initial)
    const [notice, setNotice] = React.useState('')

    React.useEffect(() => {
      setDraft(props.current ?? props.catalog?.current ?? { provider: '', model: '' })
    }, [props.current, props.catalog])

    const models = providers.find(provider => provider.id === draft.provider)?.models ?? []
    const selectedModel = models.find(model => model.id === draft.model)
    const efforts = selectedModel?.reasoning?.efforts ?? []
    const effortValue = draft.reasoningEffort ?? preferredEffort(selectedModel)
    const activeName =
      props.current === null
        ? tr('model.default')
        : `${props.current.provider} / ${props.current.model}`

    return h(
      Panel,
      {
        title: tr('model.title'),
        hint: tr('model.hint'),
        actions: h(
          'span',
          { className: 'drea-hint' },
          `${tr('model.active')}: ${activeName}`,
        ),
      },
      props.catalog === null
        ? h('p', { className: 'drea-empty' }, tr('model.unavailable'))
        : h(
            'div',
            { className: 'drea-model-page' },
            h(
              'div',
              { className: 'drea-field' },
              h('label', { className: 'drea-label' }, tr('model.provider')),
              h(
                'select',
                {
                  className: 'drea-select',
                  value: draft.provider,
                  onChange: (event: InputEvent) => {
                    const providerId = event.target.value
                    const first = providers.find(provider => provider.id === providerId)?.models[0]
                    const effort = preferredEffort(first)
                    setDraft({
                      provider: providerId,
                      model: first?.id ?? '',
                      ...(effort === undefined ? {} : { reasoningEffort: effort }),
                    })
                  },
                },
                ...providers.map(provider => h('option', { key: provider.id, value: provider.id }, provider.name)),
              ),
            ),
            h(
              'div',
              { className: 'drea-field' },
              h('label', { className: 'drea-label' }, tr('model.model')),
              h(
                'select',
                {
                  className: 'drea-select',
                  value: draft.model,
                  onChange: (event: InputEvent) => {
                    const next = models.find(model => model.id === event.target.value)
                    const effort = preferredEffort(next)
                    setDraft({
                      ...draft,
                      model: event.target.value,
                      ...(effort === undefined
                        ? { reasoningEffort: undefined }
                        : { reasoningEffort: effort }),
                    })
                  },
                },
                ...models.map(entry => h('option', { key: entry.id, value: entry.id }, entry.name)),
              ),
            ),
            efforts.length === 0
              ? null
              : h(
                  'div',
                  { className: 'drea-field' },
                  h('label', { className: 'drea-label' }, tr('model.effort')),
                  h(
                    'select',
                    {
                      className: 'drea-select',
                      value: effortValue ?? '',
                      onChange: (event: InputEvent) => setDraft({
                        ...draft,
                        ...(event.target.value === ''
                          ? { reasoningEffort: undefined }
                          : { reasoningEffort: event.target.value }),
                      }),
                    },
                    ...efforts.map(effort =>
                      h('option', { key: effort.id, value: effort.id }, effort.name)),
                  ),
                  h('p', { className: 'drea-hint' }, tr('model.effortHint')),
                ),
            h(
              'div',
              { className: 'drea-toolbar' },
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-btn drea-btn-primary',
                  disabled: draft.provider === '' || draft.model === '',
                  onClick: () => {
                    props.onChange(draft)
                    setNotice(tr('model.saved'))
                  },
                },
                tr('model.save'),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'drea-btn',
                  onClick: () => {
                    props.onChange(null)
                    setNotice(tr('model.followDefault'))
                  },
                },
                tr('model.useDefault'),
              ),
              notice === '' ? null : h('span', { className: 'drea-hint' }, notice),
            ),
            h('p', { className: 'drea-hint' }, tr('model.pageHint')),
          ),
    )
  }

  function Workbench(): ReactElement {
    const [status, setStatus] = React.useState<StatusSnapshot | null>(null)
    const [catalog, setCatalog] = React.useState<CatalogView | null>(null)
    const [jobs, setJobs] = React.useState<JobView[]>([])
    const [error, setError] = React.useState<string | null>(null)
    const [tab, setTab] = React.useState<TabId>('chat')
    const [loading, setLoading] = React.useState(false)
    const [restarting, setRestarting] = React.useState(false)
    const [workspaceOpen, setWorkspaceOpen] = React.useState(false)
    const [modelCatalog, setModelCatalog] = React.useState<ModelCatalogView | null>(null)
    const [modelChoice, setModelChoice] = React.useState<ModelChoice | null>(null)

    const load = React.useCallback(async (force = false): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const [nextStatus, nextCatalog, nextJobs] = await Promise.all([
          getStatus(deps.fetchImpl, force),
          getCatalog(deps.fetchImpl),
          listJobs(deps.fetchImpl),
        ])
        setStatus(nextStatus)
        setCatalog(nextCatalog)
        setJobs(Array.isArray(nextJobs) ? nextJobs : [])
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      } finally {
        setLoading(false)
      }
    }, [])

    React.useEffect(() => {
      void load(false)
    }, [load])

    // The Host can be reloaded under a still-open page (plugin off/on). Poll the
    // contract version so a stale 6 cannot keep shouting after Host 8 is live.
    React.useEffect(() => {
      let alive = true
      const timer = setInterval(() => {
        void getStatus(deps.fetchImpl, true)
          .then(next => {
            if (alive) setStatus(next)
          })
          .catch(() => {
            /* keep the last snapshot while the Host restarts */
          })
      }, 5000)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [])

    React.useEffect(() => {
      let alive = true
      void getModels(deps.fetchImpl)
        .then(catalog => {
          if (!alive) return
          setModelCatalog(catalog)
          setModelChoice(readStoredModel(catalog))
        })
        .catch(() => {
          /* the model tab shows an unavailable state */
        })
      return () => {
        alive = false
      }
    }, [])

    const chooseModel = React.useCallback((choice: ModelChoice | null): void => {
      setModelChoice(choice)
      if (choice === null) clearStoredModel()
      else writeStoredModel(choice)
    }, [])

    const restart = React.useCallback(async (): Promise<void> => {
      setRestarting(true)
      try {
        await restartServer(deps.fetchImpl)
        // The stdio client reconnects in the background; poll until it is up
        // (or give up) so the page does not show a stale "disconnected".
        for (let attempt = 0; attempt < 6; attempt += 1) {
          await new Promise<void>(resolve => setTimeout(resolve, 1500))
          const next = await getStatus(deps.fetchImpl, true)
          if (next.mcp.connected) break
        }
      } catch (caught) {
        setError(tr('errors.requestFailed', { message: messageOf(caught) }))
      } finally {
        setRestarting(false)
      }
      await load(true)
    }, [load])

    const mismatch = status !== null && status.contractVersion !== CONTRACT_VERSION
    const mcp = status?.mcp
    const tabs: ReadonlyArray<{ id: TabId; label: string }> = [
      { id: 'chat', label: tr('tabs.chat') },
      { id: 'jobs', label: tr('tabs.jobs') },
      { id: 'engines', label: tr('tabs.engines') },
      { id: 'catalog', label: tr('tabs.catalog') },
      { id: 'models', label: tr('tabs.models') },
    ]
    return h(
      'div',
      { className: 'drea-root' },
      h(
        'header',
        { className: 'drea-header' },
        h('h1', { className: 'drea-title' }, tr('tab.label')),
        h(
          'div',
          { className: 'drea-toolbar drea-header-tools' },
          h(Pill, {
            tone: mcp?.connected === true ? 'ok' : status === null ? 'idle' : 'warn',
            label: mcp?.connected === true ? tr('status.connected') : tr('status.disconnected'),
          }),
          h(
            'button',
            {
              type: 'button',
              className: 'drea-btn',
              onClick: () => void load(true),
              disabled: loading,
            },
            tr('status.refresh'),
          ),
        ),
      ),
      h(
        'div',
        { className: 'drea-tabs', role: 'tablist' },
        tab === 'chat'
          ? h(
              'button',
              {
                type: 'button',
                className: workspaceOpen ? 'drea-ws-trigger is-open' : 'drea-ws-trigger',
                'aria-expanded': workspaceOpen ? 'true' : 'false',
                onClick: () => setWorkspaceOpen(value => !value),
              },
              '☰',
              h('span', null, tr('workspace.title')),
            )
          : null,
        ...tabs.map(item =>
          h(
            'button',
            {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': tab === item.id ? 'true' : 'false',
              className: tab === item.id ? 'drea-tab is-active' : 'drea-tab',
              onClick: () => setTab(item.id),
            },
            item.label,
          ),
        ),
      ),
      error === null ? null : h('p', { className: 'drea-error drea-page-error' }, error),
      mismatch
        ? h(
            'p',
            { className: 'drea-error drea-page-error' },
            tr('status.contractMismatch', {
              page: CONTRACT_VERSION,
              host: status?.contractVersion ?? '?',
            }),
          )
        : null,
      tab === 'chat'
        ? h(Thread, {
            status,
            workspaceOpen,
            onWorkspaceClose: () => setWorkspaceOpen(false),
            model: modelChoice,
          })
        : h(
            'div',
            { className: 'drea-page' },
            tab === 'jobs'
              ? h(Diagnostics, { jobs, onRefresh: () => void load(true) })
              : tab === 'engines'
                ? h(Engines, {
                    status,
                    onRefresh: () => void load(true),
                    onRestart: () => void restart(),
                    restarting,
                  })
                : tab === 'models'
                  ? h(ModelPanel, {
                      catalog: modelCatalog,
                      current: modelChoice,
                      onChange: chooseModel,
                    })
                  : h(Catalog, { catalog }),
          ),
      h('span', { style: visuallyHidden }, 'dsh-rea'),
    )
  }

  return Workbench
}

function summaryOf(job: JobView | null): { kind: JobKind; state: JobView['state']; target?: string; text?: string; durationMs?: number } | null {
  if (job === null) return null
  return {
    kind: job.kind,
    state: job.state,
    ...(job.target === undefined ? {} : { target: job.target }),
    ...(job.result?.text === undefined ? {} : { text: job.result.text }),
    ...(job.durationMs === undefined ? {} : { durationMs: job.durationMs }),
  }
}

function chatExamples(t: (key: string) => string): string[] {
  return [t('chat.example1'), t('chat.example2'), t('chat.example3')]
}

/** True when a drag carries files (not selected text). */
export function hasFileDrag(event: { dataTransfer: { types: readonly string[] } | null }): boolean {
  return event.dataTransfer !== null && Array.from(event.dataTransfer.types).includes('Files')
}

/** Quote a dropped path so the model reads one `@` token even with spaces. */
export function mentionTokenForPath(path: string): string {
  return /[\s"]/u.test(path) ? `@"${path.replace(/"/g, '\\"')}"` : `@${path}`
}

/** Encode bytes as base64 in bounded chunks (safe for multi-MB files). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

/** Read one dropped file as base64 for `POST /rea/api/files/import`. */
export async function fileToBase64(file: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await file.arrayBuffer()))
}

/** Compact byte count for drop banners. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(0)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${String(bytes)} B`
}

/** `@` token at the end of the composer, or null when there is none. */
export function mentionToken(input: string): string | null {
  const match = /(?:^|\s)@([^\s@]*)$/.exec(input)
  return match === null ? null : (match[1] ?? '')
}

/** Folder to file a new conversation under, inferred from the target. */
export function workspaceFromTarget(target: string): string {
  const trimmed = target.trim()
  if (trimmed === '') return '未分组'
  const folder = parentDir(trimmed)
  return folder === '' ? '未分组' : folder
}

/**
 * Resolve the folder for a new conversation.
 *
 * An explicit per-group override wins, including the ungrouped bucket; otherwise
 * keep the current folder, then fall back to the target file's folder.
 *
 * @param override - workspace group clicked by the per-group plus button.
 * @param current - workspace of the active conversation.
 * @param target - current target file path.
 * @returns a workspace path, or `未分组` for the ungrouped bucket.
 */
export function newConversationWorkspace(
  override: string | undefined,
  current: string,
  target: string,
): string {
  if (override !== undefined) {
    const requested = override.trim()
    return requested === '' || requested === '未分组' ? '未分组' : requested
  }
  return current !== '' && current !== '未分组'
    ? current
    : workspaceFromTarget(target)
}

/** Last folder segment of a workspace path; `未分组` for the empty bucket. */
export function workspaceNameOf(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '').trim()
  if (trimmed === '' || trimmed === '未分组') return '未分组'
  const cut = trimmed.replace(/\\/g, '/').split('/').pop()
  return cut === undefined || cut === '' ? trimmed : cut
}

export function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return `${value}`
}

/** Cache-read share of the prompt: cached tokens over cached + fresh input. */
export function cachePercent(stats: RunStats): number {
  const prompt = stats.inputTokens + stats.cacheReadTokens
  if (prompt <= 0) return 0
  return Math.min(100, Math.round((stats.cacheReadTokens / prompt) * 100))
}

/** One row in the right-side conversation record list. */
export interface ConversationRecord {
  id: string
  kind: 'user' | 'assistant' | 'tool'
  /** Tool name for `kind: 'tool'`; absent on message records. */
  name?: string
  /** Single-line label shown in the list. */
  summary: string
  /** Full message text for user/assistant records. */
  text: string
  /** Tool arguments, when the record is a tool call. */
  input?: string
  /** Tool result, when the record is a tool call. */
  output?: string
  ok?: boolean
}

/**
 * Flatten durable turns into the record rows DSH shows in its right details
 * pane: each message plus each tool call, in chronological order.
 *
 * @param turns - stored conversation turns from the Host.
 * @returns records with stable IDs derived from the turn and tool-call IDs.
 */
export function conversationRecords(turns: StoredTurn[]): ConversationRecord[] {
  const records: ConversationRecord[] = []
  for (const turn of turns) {
    records.push({
      id: `${turn.id}:message`,
      kind: turn.role,
      summary: oneLine(turn.text),
      text: turn.text,
    })
    for (const tool of turn.trace ?? []) {
      records.push({
        id: `${turn.id}:${tool.callId}`,
        kind: 'tool',
        name: tool.name,
        summary: oneLine(toolSummary(tool.name, tool.arguments || tool.result || '')) || tool.name,
        text: '',
        input: tool.arguments,
        output: tool.result,
        ok: tool.ok,
      })
    }
  }
  return records
}

/** Collapse whitespace and bound one summary line. */
function oneLine(text: string, limit = 92): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= limit ? flat : `${flat.slice(0, limit)}…`
}

/** Group conversations by workspace, preserving explicit empty workspaces. */
/**
 * Keep at most one untouched “新对话” entry in the workspace list.
 *
 * A draft is an empty conversation still carrying the default title. Only the
 * active draft (or the newest one) stays visible; older empty twins created by
 * repeated clicks must not stack under the groups.
 *
 * @param items - rail summaries.
 * @param activeId - currently open conversation.
 * @returns the same list with surplus empty drafts removed.
 */
export function collapseEmptyConversations(
  items: ConversationSummary[],
  activeId = '',
): ConversationSummary[] {
  const drafts = items.filter(
    item => item.turnCount === 0 && item.title === '新对话' && !item.archived,
  )
  if (drafts.length <= 1) return items
  const keep =
    drafts.find(item => item.id === activeId) ??
    [...drafts].sort((left, right) => right.updatedAt - left.updatedAt)[0]
  if (keep === undefined) return items
  return items.filter(
    item => !(item.turnCount === 0 && item.title === '新对话' && !item.archived) || item.id === keep.id,
  )
}

export function groupByWorkspace(
  items: ConversationSummary[],
  workspaces: string[] = [],
): Array<{ workspace: string; name: string; items: ConversationSummary[] }> {
  const order: string[] = []
  const groups = new Map<string, ConversationSummary[]>()
  for (const workspace of workspaces) {
    const key = workspace.trim() === '' ? '未分组' : workspace
    if (groups.has(key)) continue
    groups.set(key, [])
    order.push(key)
  }
  for (const item of items) {
    const key = item.workspace === '' ? '未分组' : item.workspace
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)?.push(item)
  }
  return order.map(workspace => ({
    workspace,
    name: workspaceNameOf(workspace),
    items: groups.get(workspace) ?? [],
  }))
}

const MODEL_KEY = 'drea.model'

/** Saved per-turn model route, validated against the catalog. */
export function readStoredModel(catalog: ModelCatalogView): ModelChoice | null {
  try {
    const raw = globalThis.localStorage?.getItem(MODEL_KEY)
    if (raw === null || raw === undefined) return null
    const parsed = JSON.parse(raw) as Partial<ModelChoice>
    if (typeof parsed.provider !== 'string' || typeof parsed.model !== 'string') return null
    const provider = catalog.providers.find(item => item.id === parsed.provider)
    if (provider === undefined) return null
    if (!provider.models.some(item => item.id === parsed.model)) return null
    const model = provider.models.find(item => item.id === parsed.model)
    const efforts = model?.reasoning?.efforts ?? []
    const valid = typeof parsed.reasoningEffort === 'string'
      && efforts.some(effort => effort.id === parsed.reasoningEffort)
    if (valid) return { provider: parsed.provider, model: parsed.model, reasoningEffort: parsed.reasoningEffort }
    const fallback = efforts.some(effort => effort.id === 'high')
      ? 'high'
      : model?.reasoning?.defaultEffort
    return {
      provider: parsed.provider,
      model: parsed.model,
      ...(fallback === undefined ? {} : { reasoningEffort: fallback }),
    }
  } catch {
    return null
  }
}

/** Persist the model route for this browser profile. */
export function writeStoredModel(choice: ModelChoice): void {
  try {
    globalThis.localStorage?.setItem(MODEL_KEY, JSON.stringify(choice))
  } catch {
    /* storage may be blocked; the in-memory choice still applies */
  }
}

/** Forget the saved route so the Host default applies again. */
export function clearStoredModel(): void {
  try {
    globalThis.localStorage?.removeItem(MODEL_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * Directory the picker opens when the field is empty.
 *
 * Preference order: the folder of the configured Node runtime (a real engine
 * directory on this machine), then the drive root; never the host process CWD,
 * which is unpredictable inside the Electron app.
 */
function pickerRoot(status: StatusSnapshot | null, target: string): string {
  const trimmed = target.trim()
  const targetDir = trimmed.replace(/[\\/][^\\/]*$/, '')
  if (targetDir !== '' && targetDir !== trimmed) return targetDir.replace(/\//g, '\\')
  const nodePath = status?.runtime.nodePath ?? ''
  const drive = /^([A-Za-z]:)/.exec(nodePath)
  if (drive !== null) return `${drive[1]}\\`
  return 'C:\\'
}

/** Best-effort directory of a path a user typed (file or folder). */
export function parentDir(path: string): string {
  const normalised = path.replace(/\//g, '\\')
  if (/^[A-Za-z]:\\?$/.test(normalised)) return `${normalised.slice(0, 2)}\\`
  const cut = normalised.replace(/\\+$/, '').replace(/\\[^\\]*$/, '')
  return cut === '' || cut === normalised ? normalised : cut
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Whether a job state is terminal (re-exported for the UI tests). */
export function isFinalState(state: JobView['state']): boolean {
  return DONE_STATES.has(state)
}

/**
 * Capability panel: one row per format family, then every provider's
 * readiness. Kept as a factory so the panel can be rendered and tested on its
 * own; the workbench only supplies the React runtime and the translator.
 *
 * @param React - host React runtime.
 * @param tr - bound translator.
 * @returns the panel component.
 */
export function createCapabilityPanel(
  React: ReactApi,
  tr: Translate,
): FC<{ view: CatalogCapabilities }> {
  const h = React.createElement

  return function CapabilityPanel(props: { view: CatalogCapabilities }): ReactElement {
    const { formats, providers } = props.view
    return h(
      'section',
      { className: 'drea-caps' },
      h(
        'div',
        { className: 'drea-caps-head' },
        h('h4', { className: 'drea-caps-title' }, tr('catalog.caps.title')),
        h('p', { className: 'drea-caps-note' }, tr('catalog.caps.note')),
      ),
      h(
        'div',
        { className: 'drea-caps-table' },
        ...formats.map(row =>
          h(
            'div',
            { key: row.id, className: 'drea-caps-row', 'data-support': row.support },
            h(
              'div',
              { className: 'drea-caps-what' },
              h('div', { className: 'drea-caps-label' }, tr(`catalog.caps.rows.${row.id}.title`)),
              h(
                'div',
                { className: 'drea-caps-chips' },
                ...row.formats.map(name => h('span', { key: name, className: 'drea-caps-chip' }, name)),
              ),
            ),
            h('p', { className: 'drea-caps-detail' }, tr(`catalog.caps.rows.${row.id}.detail`)),
            h(
              'div',
              { className: 'drea-caps-side' },
              h(
                'span',
                { className: `drea-caps-state is-${row.support}` },
                tr(`catalog.caps.state.${row.support}`),
              ),
              row.provider === undefined
                ? null
                : h('span', { className: 'drea-caps-requires' }, tr(`catalog.caps.providers.${row.provider}`)),
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'drea-caps-providers' },
        h('div', { className: 'drea-caps-sub' }, tr('catalog.caps.providersTitle')),
        ...providers.map(row =>
          h(
            'div',
            { key: row.id, className: 'drea-caps-provider' },
            h('span', { className: 'drea-caps-dot', 'data-on': row.installed ? 'true' : undefined }),
            h('span', { className: 'drea-caps-provider-name' }, tr(`catalog.caps.providers.${row.id}`)),
            h('code', { className: 'drea-caps-env' }, row.envVariable),
            h(
              'span',
              { className: 'drea-caps-provider-state' },
              row.installed
                ? tr('catalog.caps.ready')
                : row.value === undefined
                  ? tr('catalog.caps.notConfigured')
                  : tr('catalog.caps.notReady'),
            ),
            row.value === undefined
              ? null
              : h('span', { className: 'drea-caps-path', title: row.value }, row.value),
          ),
        ),
        h('p', { className: 'drea-caps-foot' }, tr('catalog.caps.foot')),
      ),
    )
  }
}
