/**
 * 对话首页：欢迎态（Hero + 输入器居中）与对话态（过程链 + 输入器沉底）。
 *
 * 分层：
 * 1. `useDialogue` 管协议与状态；
 * 2. `renderComposer` / `workspaceElement` / `renderTurn` 各管一块渲染；
 * 3. 本文件只做装配、拖放与页签。
 *
 * 右侧固定是 REA 工作区（工作区分组 + 多会话），不再列作品；
 * 输入器没有按钮栏：`@` / `/` 由输入触发，模型只在设置页选择。
 */

import type { RunEventView, StatsView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import type { SessionHistory, SessionsClient } from './sessions.js'
import type { FilesClient } from './files.js'
import type { QuestionsClient } from './questions.js'
import type { SkillCatalogView, SkillRow } from './skills.js'
import type { SubagentList } from './subagents.js'
import { useDialogue } from './dialogue.js'
import { renderComposer, restoreCaret } from './composer.js'
import { replaceToken, type TokenHit } from './composer-token.js'
import { usePicker } from './picker.js'
import { workspaceElement } from './workspace.js'
import { questionNavElement } from './question-nav.js'
import { createActivityGroup, renderLiveTurn, renderTurn } from './render-turn.js'
import { liveHint, useLiveClock } from './live.js'
import { createQuestionCard } from './question-card.js'
import { bottomOf, isNearBottom } from './scroll.js'
import { renderStats, renderTrace } from './stats-view.js'
import { readFileAsBase64, MAX_DROP_FILE_BYTES } from './files.js'
import { readPrefs, writePrefs } from '../design-prefs.js'
import type { ReactApi, Translate } from '../types.js'

/** 三个页签。 */
type ShellTab = 'chat' | 'trace' | 'stats'

/** 对话页依赖。 */
export interface ConversationShellDeps {
  React: ReactApi
  t: Translate
  chat: ChatClient
  /** 会话与工作区管理；缺省时右侧面板不出现。 */
  sessions?: SessionsClient
  /** 文件引用与拖放；缺省时 `@` 只有空列表。 */
  files?: FilesClient
  /** `ask_user_question` 轮询；缺省时不显示选择卡。 */
  questions?: QuestionsClient
  /** `/` 菜单里的技能清单；带会话 id 以便宿主解析工作目录。 */
  skills?: (conversationId?: string) => Promise<SkillCatalogView>
  /** 子代理列表与取消；缺省时统计页显示"未启用"。 */
  subagents?: (conversationId: string) => Promise<SubagentList>
  cancelSubagent?: (sessionId: string) => Promise<boolean>
}

function tabButton(deps: ConversationShellDeps, id: ShellTab, active: ShellTab, onPick: (id: ShellTab) => void): unknown {
  const React = deps.React
  return React.createElement(
    'button',
    { key: id, type: 'button', className: 'dsdc-tab', 'data-active': String(active === id), onClick: () => onPick(id) },
    deps.t(`chat.tab.${id}`),
  )
}

/**
 * 创建对话页组件。
 *
 * @param deps - React、翻译、对话 / 会话 / 文件 / 问题客户端。
 * @returns `home` 页使用的 React 组件。
 */
export function createConversationShell(deps: ConversationShellDeps): unknown {
  const ActivityGroup = createActivityGroup(deps)
  const QuestionCard = createQuestionCard(deps)
  return function ConversationShell(): unknown {
    const React = deps.React
    const [tab, setTab] = React.useState<ShellTab>('chat')
    const [panelOpen, setPanelOpen] = React.useState(false)
    const [dragActive, setDragActive] = React.useState(false)
    const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
    const [prefs, setPrefs] = React.useState(readPrefs())
    const [subagentView, setSubagentView] = React.useState<SubagentList | null>(null)
    const state = useDialogue(deps)
    // 运行期秒表：有它在，思考/等工具时提示每秒都在变，不会像“卡住”。
    const clock = useLiveClock(React, state.busy)
    const hint = state.busy ? liveHint(state.live, clock, deps.t) : ''
    const scrollRef = React.useRef<HTMLElement | null>(null)
    /** 打开会话先落到底部；用户主动上翻后暂停跟随，回到底部再恢复。 */
    const stickRef = React.useRef(true)
    const boxRef = React.useRef<unknown>(null)
    const inputRef = React.useRef<unknown>(null)
    const caretRef = React.useRef<number | null>(null)
    const picker = usePicker(React, {
      ...(deps.files === undefined ? {} : { files: deps.files }),
      skills: skillRows,
      boxRef,
      onInsert: (insert: string, token: TokenHit) => {
        const next = replaceToken(state.draft, token, insert)
        caretRef.current = next.caret
        state.setDraft(next.text)
      },
    })

    // 写回后把光标放回输入框；只在插入发生时执行一次。
    React.useEffect(() => {
      if (caretRef.current === null) return
      const caret = caretRef.current
      caretRef.current = null
      restoreCaret(inputRef, caret)
    }, [state.draft])

    // 每次 `/` 菜单展开都拉一次：安装/更新技能后无需重启，失败也能下次重试。
    React.useEffect(() => {
      if (picker.view?.kind !== 'slash' || deps.skills === undefined) return
      let alive = true
      void deps.skills(state.dialogue.conversationId).then(catalog => {
        if (alive) setSkillRows(catalog.rows)
      }).catch(() => {
        // 目录失败只影响菜单：保留空列表，下次展开重试，输入本身不受影响。
        if (alive) setSkillRows([])
      })
      return () => {
        alive = false
      }
    }, [picker.view?.kind, state.dialogue.conversationId, deps.skills])

    // 子代理栏只在统计页轮询；切走立即停。
    React.useEffect(() => {
      const client = deps.subagents
      if (tab !== 'stats' || client === undefined) return
      let alive = true
      const tick = (): void => {
        if (!alive) return
        void client(state.dialogue.conversationId).then(view => {
          if (alive) setSubagentView(view)
        })
      }
      tick()
      const timer = setInterval(tick, 2000)
      return () => {
        alive = false
        clearInterval(timer)
      }
    }, [tab, deps.subagents, state.dialogue.conversationId])

    /** 落到底部：首帧先滚，下一帧再补一次，避免历史/输入卡撑高后停在半途。 */
    const stickBottom = (force: boolean): void => {
      const node = scrollRef.current
      if (node === null || node === undefined) return
      const settle = (): void => {
        if (force || stickRef.current) node.scrollTop = bottomOf(node.scrollHeight)
      }
      settle()
      if (typeof requestAnimationFrame !== 'function') return
      requestAnimationFrame(() => requestAnimationFrame(settle))
    }

    // 打开/切换会话先落到底部；之后只在用户仍在底部附近时跟随流式输出。
    React.useEffect(() => {
      stickRef.current = true
      stickBottom(true)
    }, [state.dialogue.conversationId])

    React.useEffect(() => {
      if (!stickRef.current) return
      stickBottom(false)
    }, [state.dialogue.turns.length, state.live.text, state.live.rows.length])

    // Markdown/字体晚一帧撑高时 scrollHeight 还会变；贴底状态下用尺寸观察补滚。
    React.useEffect(() => {
      const node = scrollRef.current
      const thread = node?.querySelector('.dsdc-thread') ?? null
      if (node === null || node === undefined || thread === null || typeof ResizeObserver !== 'function') return undefined
      const observer = new ResizeObserver(() => {
        if (stickRef.current) node.scrollTop = bottomOf(node.scrollHeight)
      })
      observer.observe(thread)
      return () => observer.disconnect()
    }, [state.dialogue.conversationId, tab])

    async function importFiles(files: FileList | File[]): Promise<void> {
      if (deps.files === undefined) return
      for (const file of Array.from(files)) {
        if (file.size > MAX_DROP_FILE_BYTES) {
          state.setFailure({ code: 'FILE_TOO_LARGE', message: `${file.name} 超过 64 MiB` })
          continue
        }
        try {
          const base64 = await readFileAsBase64(file)
          const saved = await deps.files.importFile(file.name, base64)
          state.addAttachment({ path: saved.path, name: saved.name, bytes: saved.bytes })
        } catch (error) {
          state.setFailure({ code: 'DROP', message: error instanceof Error ? error.message : String(error) })
        }
      }
    }

    // 整页拖放：只处理带 Files 的拖拽；离开窗口时收起浮层。
    React.useEffect(() => {
      const win = globalThis.window
      if (typeof win?.addEventListener !== 'function') return
      let depth = 0
      const hasFiles = (event: DragEvent): boolean => Array.isArray(event.dataTransfer?.types)
        && event.dataTransfer.types.includes('Files')
      const onEnter = (event: DragEvent): void => {
        if (!hasFiles(event)) return
        depth += 1
        setDragActive(true)
      }
      const onOver = (event: DragEvent): void => {
        if (hasFiles(event)) event.preventDefault()
      }
      const onLeave = (): void => {
        depth = Math.max(0, depth - 1)
        if (depth === 0) setDragActive(false)
      }
      const onDrop = (event: DragEvent): void => {
        if (!hasFiles(event)) return
        event.preventDefault()
        depth = 0
        setDragActive(false)
        const files = event.dataTransfer?.files
        if (files !== undefined && files !== null) void importFiles(files)
      }
      win.addEventListener('dragenter', onEnter)
      win.addEventListener('dragover', onOver)
      win.addEventListener('dragleave', onLeave)
      win.addEventListener('drop', onDrop)
      return () => {
        win.removeEventListener('dragenter', onEnter)
        win.removeEventListener('dragover', onOver)
        win.removeEventListener('dragleave', onLeave)
        win.removeEventListener('drop', onDrop)
      }
    }, [deps.files])

    const applyPrefs = (next: Partial<typeof prefs>): void => {
      const merged = { ...prefs, ...next }
      setPrefs(merged)
      writePrefs(merged)
    }

    /** 删除会话后：若是当前会话，清掉模型偏好，回到宿主默认。 */
    const afterDelete = (view: SessionHistory, removedId: string): void => {
      const removedActive = removedId !== '' && removedId === state.dialogue.conversationId
      state.applyHistory(view)
      if (removedActive || removedId === '') applyPrefs({ modelRoute: null, reasoningEffort: null })
    }

    const mode = state.phase === 'welcome' && tab === 'chat' && !panelOpen ? 'welcome' : 'chat'
    const live = state.live
    const hasLive = live.startedAt !== 0 || live.text !== '' || live.rows.length > 0
    const body = tab === 'trace'
      ? renderTrace(deps, state.events as RunEventView[])
      : tab === 'stats'
        ? renderStats(deps, state.stats as StatsView | null, state.dialogue.turns.length, subagentView, id => void deps.cancelSubagent?.(id))
        : null
    const composer = tab === 'chat'
      ? renderComposer({
          React,
          t: deps.t,
          state,
          picker,
          skills: skillRows,
          dragActive,
          card: QuestionCard,
          boxRef,
          inputRef,
          onImport: files => void importFiles(files),
        })
      : null
    const modelLabel = prefs.modelRoute === null
      ? deps.t('chat.model.default')
      : `${prefs.modelRoute.provider} · ${prefs.modelRoute.model}`
    const panel = panelOpen && deps.sessions !== undefined
      ? workspaceElement({
          React,
          t: deps.t,
          sessions: deps.sessions,
          activeId: state.dialogue.conversationId,
          busy: state.busy || state.switching,
          onOpen: id => state.open(id),
          onCreated: view => state.applyHistory(view),
          onDeleted: afterDelete,
        })
      : null
    const questionNav = questionNavElement({
      React,
      t: deps.t,
      turns: state.dialogue.turns,
      scrollRef,
      layout: 'slot',
    })

    return React.createElement(
      'div',
      { className: 'dsdc-root', 'data-mode': mode, 'data-panel': String(panelOpen) },
      mode === 'welcome'
        ? React.createElement(
            React.Fragment,
            null,
            React.createElement('button', {
              type: 'button',
              className: 'dsdc-ws-dock',
              'aria-expanded': String(panelOpen),
              onClick: () => setPanelOpen(true),
            }, deps.t('chat.ws.title')),
            React.createElement(
              'div',
              { className: 'dsdc-welcome' },
              React.createElement('span', { className: 'dsdc-kicker' }, deps.t('chat.hero.kicker')),
              React.createElement(
                'h1',
                { className: 'dsdc-hero-title', 'aria-label': deps.t('chat.hero.title') },
                ...Array.from(deps.t('chat.hero.title')).map((char, index) => React.createElement(
                  'span',
                  {
                    key: `${char}-${index}`,
                    className: 'dsdc-hero-char',
                    'aria-hidden': 'true',
                    style: { animationDelay: `${80 + index * 55}ms` },
                  },
                  char === ' ' ? '\u00A0' : char,
                )),
              ),
              composer,
              React.createElement(
                'div',
                { className: 'dsdc-examples' },
                ...['ppt', 'page', 'card', 'copy'].map(id => React.createElement(
                  'button',
                  { key: id, type: 'button', className: 'dsdc-example', onClick: () => state.setDraft(deps.t(`chat.example.${id}`)) },
                  deps.t(`chat.example.${id}`),
                )),
              ),
            ),
          )
        : React.createElement(
            React.Fragment,
            null,
            React.createElement(
              'div',
              { className: 'dsdc-head' },
              React.createElement('div', { className: 'dsdc-tabs' },
                tabButton(deps, 'chat', tab, setTab),
                tabButton(deps, 'trace', tab, setTab),
                tabButton(deps, 'stats', tab, setTab)),
              React.createElement('span', { className: 'dsdc-model-badge', title: deps.t('chat.model.badge') }, modelLabel),
              React.createElement('button', {
                type: 'button',
                className: 'dsdc-side-toggle',
                'aria-expanded': String(panelOpen),
                onClick: () => setPanelOpen(!panelOpen),
              }, deps.t('chat.ws.title')),
            ),
            React.createElement(
              'div',
              { className: 'dsdc-body' },
              questionNav,
              React.createElement(
                'div',
                {
                  className: 'dsdc-scroll',
                  ref: scrollRef,
                  onScroll: (event: unknown) => {
                    const node = (event as { currentTarget: { scrollTop: number; scrollHeight: number; clientHeight: number } }).currentTarget
                    stickRef.current = isNearBottom(node.scrollTop, node.scrollHeight, node.clientHeight)
                  },
                },
                tab !== 'chat' ? null : React.createElement(
                  'div',
                  { className: 'dsdc-thread' },
                  state.dialogue.turns.length === 0 && !hasLive
                    ? React.createElement('p', { className: 'dsdc-empty' }, deps.t('chat.thread.empty'))
                    : null,
                  ...state.dialogue.turns.map(turn => renderTurn(deps, ActivityGroup, turn)),
                  hasLive ? renderLiveTurn(deps, ActivityGroup, live.rows, live.text, hint) : null,
                ),
                body,
              ),
              panel,
            ),
            composer,
          ),
    )
  }
}
