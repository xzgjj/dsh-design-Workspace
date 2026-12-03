/**
 * 对话页：我们自己的薄壳（对话 / 轨迹 / 统计），不再渲染 vendor 的整页工作台。
 *
 * 这里只做装配：聊天客户端 + React 壳 + 样式。所有协议细节在
 * `chat-client.ts`，所有帧解析在 `sse.ts`，所有字段归一在
 * `shared/chat-view.ts`——任意一层单独替换都不影响另外两层。
 */

import { createChatClient } from './chat-client.js'
import { bindFetch } from '../fetch.js'
import { createConversationShell } from './shell.js'
import { createFilesClient } from './files.js'
import { createQuestionsClient } from './questions.js'
import { createWorksClient } from './works.js'
import { listModels } from './models.js'
import { listSkills } from './skills.js'
import { cancelSubagent, listSubagents } from './subagents.js'
import { CONVERSATION_CSS as SHELL_CSS } from './style.js'
import type { ChatClient } from './chat-client.js'
import type { FetchLike, ReactApi, Translate } from '../types.js'

/** 对话页依赖：React 与宿主 fetch 由入口注入，翻译走插件命名空间。 */
export interface ConversationDeps {
  React: ReactApi
  t: Translate
  fetchImpl?: FetchLike | undefined
  /** 与工位共用的对话客户端；缺省时按 fetch 新建一个。 */
  chat?: ChatClient | undefined
  /** 打开作品库（整页面板注入）；缺省时面板只列不跳。 */
  openWorks?: () => void
}

/**
 * 创建对话页组件。
 *
 * @param deps - React、翻译与可选 fetch（测试注入）。
 * @returns React 组件（FC），由整页面板放在 `home` 页。
 */
export function createConversationPage(deps: ConversationDeps): unknown {
  // 组件可能被单独挂载（测试/工位），这里再绑一次接收者，避免直接透传 window.fetch。
  const upstream: FetchLike = bindFetch(deps.fetchImpl)
  return createConversationShell({
    React: deps.React,
    t: deps.t,
    chat: deps.chat ?? createChatClient({ fetchImpl: upstream }),
    files: createFilesClient({ fetchImpl: upstream }),
    questions: createQuestionsClient({ fetchImpl: upstream }),
    works: createWorksClient({ fetchImpl: upstream }),
    models: () => listModels(upstream),
    skills: () => listSkills(upstream),
    subagents: conversationId => listSubagents(upstream, conversationId),
    cancelSubagent: sessionId => cancelSubagent(upstream, sessionId),
    ...(deps.openWorks === undefined ? {} : { openWorks: deps.openWorks }),
  })
}

/** 对话壳样式；与插件主题一起注入，`dsdc-` 前缀不与 `dsd-` 冲突。 */
export const CONVERSATION_CSS = SHELL_CSS
