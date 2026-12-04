/**
 * 对话首页：欢迎态（Hero + 输入器居中）与对话态（过程链 + 输入器沉底）。
 *
 * 分层：
 * 1. `useDialogue` 管协议与状态；
 * 2. `shell-hooks` 管副作用（技能目录、子代理轮询、贴底滚动、拖放）；
 * 3. `shell-views` 管版式；
 * 4. 本文件只做依赖装配与三处短回调，不再持有 DOM 结构。
 *
 * 右侧固定是 REA 工作区（工作区分组 + 多会话），不再列作品；
 * 输入器没有按钮栏：`@` / `/` 由输入触发，模型只在设置页选择。
 */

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
import { createActivityGroup } from './render-turn.js'
import { createQuestionCard } from './question-card.js'
import { liveHint, useLiveClock } from './live.js'
import { readFileAsBase64, MAX_DROP_FILE_BYTES } from './files.js'
import { readPrefs, writePrefs } from '../design-prefs.js'
import type { ReactApi, Translate } from '../types.js'
import {
  makeAttachmentImporter,
  useCaretRestore,
  useSkillCatalog,
  useStickToBottom,
  useSubagentView,
  useWindowDropZone,
} from './shell-hooks.js'
import { chatElement, chatHeadElement, tabBodyElement, threadElement, welcomeElement, type ShellTab } from './shell-views.js'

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

/** 拖入文件的落点：超限与失败各给一条用户能读的消息。 */
function attachmentImporter(deps: ConversationShellDeps, state: ReturnType<typeof useDialogue>) {
  return makeAttachmentImporter({
    ...(deps.files === undefined ? {} : { files: deps.files }),
    accept: file => file.size <= MAX_DROP_FILE_BYTES,
    onRejected: file => state.setFailure({ code: 'FILE_TOO_LARGE', message: `${file.name} 超过 64 MiB` }),
    onAdded: saved => state.addAttachment({ path: saved.path, name: saved.name, bytes: saved.bytes }),
    onError: message => state.setFailure({ code: 'DROP', message }),
  })
}

/** 页签、工作区开关与模型偏好：三者一起决定壳的"外框"。 */
function useShellChrome(deps: ConversationShellDeps) {
  const React = deps.React
  const [tab, setTab] = React.useState<ShellTab>('chat')
  const [panelOpen, setPanelOpen] = React.useState(false)
  const [prefs, setPrefs] = React.useState(readPrefs())
  const applyPrefs = (next: Partial<typeof prefs>): void => {
    const merged = { ...prefs, ...next }
    setPrefs(merged)
    writePrefs(merged)
  }
  return { tab, setTab, panelOpen, setPanelOpen, prefs, applyPrefs }
}

/** 输入器一侧的接线：候选菜单、光标回填、技能目录、拖放导入。 */
function useComposerWiring(deps: ConversationShellDeps, state: ReturnType<typeof useDialogue>) {
  const React = deps.React
  const [skillRows, setSkillRows] = React.useState<SkillRow[]>([])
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
  useCaretRestore(React, { inputRef, caretRef, draft: state.draft, restore: restoreCaret })
  useSkillCatalog(React, {
    open: picker.view?.kind === 'slash',
    ...(deps.skills === undefined ? {} : { load: deps.skills }),
    conversationId: state.dialogue.conversationId,
    setRows: setSkillRows,
  })
  const importFiles = attachmentImporter(deps, state)
  const dragActive = useWindowDropZone(React, {
    enabled: deps.files !== undefined,
    onFiles: files => void importFiles(files),
  })
  return { skillRows, boxRef, inputRef, picker, importFiles, dragActive }
}

/** 壳的一份渲染输入：钩子已经跑完，下面只剩摆位置。 */
interface ShellPieces {
  deps: ConversationShellDeps
  state: ReturnType<typeof useDialogue>
  chrome: ReturnType<typeof useShellChrome>
  wiring: ReturnType<typeof useComposerWiring>
  scroll: ReturnType<typeof useStickToBottom>
  subagentView: SubagentList | null
  hint: string
  group: unknown
  card: unknown
}

/** 输入器：只在对话页存在；过程/统计页不渲染它。 */
function composerOf(pieces: ShellPieces): unknown {
  const { deps, state, wiring } = pieces
  if (pieces.chrome.tab !== 'chat') return null
  return renderComposer({
    React: deps.React,
    t: deps.t,
    state,
    picker: wiring.picker,
    skills: wiring.skillRows,
    dragActive: wiring.dragActive,
    card: pieces.card,
    boxRef: wiring.boxRef,
    inputRef: wiring.inputRef,
    onImport: files => void wiring.importFiles(files),
  })
}

/** 欢迎态：只有输入器与示例卡，没有页签与消息流。 */
function welcomeTree(pieces: ShellPieces, composer: unknown): unknown {
  const { deps, state, chrome } = pieces
  return welcomeElement({
    React: deps.React,
    t: deps.t,
    composer,
    panelOpen: chrome.panelOpen,
    onOpenPanel: () => chrome.setPanelOpen(true),
    onPickExample: id => state.setDraft(deps.t(`chat.example.${id}`)),
  })
}

/** 对话态：页签头 + 左侧导航 + 消息流 + 右侧工作区 + 沉底输入器。 */
function chatTree(pieces: ShellPieces, composer: unknown): unknown {
  const { deps, state, chrome, wiring } = pieces
  const React = deps.React
  const { tab, panelOpen } = chrome

  /** 删除会话后：若是当前会话，清掉模型偏好，回到宿主默认。 */
  const afterDelete = (view: SessionHistory, removedId: string): void => {
    const removedActive = removedId !== '' && removedId === state.dialogue.conversationId
    state.applyHistory(view)
    if (removedActive || removedId === '') chrome.applyPrefs({ modelRoute: null, reasoningEffort: null })
  }

  return chatElement({
    React,
    head: chatHeadElement({
      React,
      t: deps.t,
      tab,
      onTab: chrome.setTab,
      modelLabel: chrome.prefs.modelRoute === null
        ? deps.t('chat.model.default')
        : `${chrome.prefs.modelRoute.provider} · ${chrome.prefs.modelRoute.model}`,
      panelOpen,
      onTogglePanel: () => chrome.setPanelOpen(!panelOpen),
    }),
    questionNav: questionNavElement({
      React,
      t: deps.t,
      turns: state.dialogue.turns,
      scrollRef: pieces.scroll.scrollRef,
      layout: 'slot',
    }),
    scrollRef: pieces.scroll.scrollRef,
    onScroll: pieces.scroll.onScroll,
    thread: tab === 'chat'
      ? threadElement({ deps, group: pieces.group, turns: state.dialogue.turns, live: state.live, hint: pieces.hint })
      : null,
    body: tabBodyElement({
      deps,
      tab,
      events: state.events,
      stats: state.stats,
      turnCount: state.dialogue.turns.length,
      subagents: pieces.subagentView,
      onCancelSubagent: id => void deps.cancelSubagent?.(id),
    }),
    panel: panelOpen && deps.sessions !== undefined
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
      : null,
    composer,
  })
}

/** 按模式选欢迎态/对话态，并套上根节点。 */
function shellTree(pieces: ShellPieces): unknown {
  const { deps, state, chrome } = pieces
  const composer = composerOf(pieces)
  const welcome = state.phase === 'welcome' && chrome.tab === 'chat' && !chrome.panelOpen
  const inner = welcome ? welcomeTree(pieces, composer) : chatTree(pieces, composer)
  return deps.React.createElement(
    'div',
    {
      className: 'dsdc-root',
      'data-mode': welcome ? 'welcome' : 'chat',
      'data-panel': String(chrome.panelOpen),
    },
    inner,
  )
}

/** 壳组件本体：只负责跑钩子，渲染交给 `shellTree`。 */
function ConversationShellView(props: { deps: ConversationShellDeps; group: unknown; card: unknown }): unknown {
  const deps = props.deps
  const React = deps.React
  const state = useDialogue(deps)
  const chrome = useShellChrome(deps)
  const wiring = useComposerWiring(deps, state)
  // 运行期秒表：有它在，思考/等工具时提示每秒都在变，不会像"卡住"。
  const clock = useLiveClock(React, state.busy)
  const hint = state.busy ? liveHint(state.live, clock, deps.t) : ''
  const scroll = useStickToBottom(React, {
    resetKey: state.dialogue.conversationId,
    followKey: `${state.dialogue.turns.length}:${state.live.text}:${state.live.rows.length}`,
    selector: '.dsdc-thread',
  })
  const subagentView = useSubagentView(React, {
    enabled: chrome.tab === 'stats',
    ...(deps.subagents === undefined ? {} : { load: deps.subagents }),
    conversationId: state.dialogue.conversationId,
  })
  return shellTree({ deps, state, chrome, wiring, scroll, subagentView, hint, group: props.group, card: props.card })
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
    return deps.React.createElement(ConversationShellView as never, {
      deps,
      group: ActivityGroup,
      card: QuestionCard,
    } as unknown as Record<string, unknown>)
  }
}
