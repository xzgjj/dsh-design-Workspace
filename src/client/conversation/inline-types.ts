/**
 * 工位内联对话的对外类型（P31-C3）。
 *
 * 单独成文件，避免"状态机 ↔ 组件"互相 import 类型形成环：
 * 状态机（`inline-session`）、视图（`inline`）和工位页都只依赖这里。
 */

import type { TurnView } from '../../shared/chat-view.js'
import type { ChatClient } from './chat-client.js'
import type { QuestionsClient } from './questions.js'
import type { FilesClient } from './files.js'
import type { SkillCatalogView } from './skills.js'
import type { ReactApi, Translate } from '../types.js'

/** 工位要打开的一条会话：由工作区面板切过来时作为受控输入。 */
export interface InlineSessionView {
  id: string
  turns: TurnView[]
}

/** 交给外层的发送面：批注面板发消息时不用再经过草稿。 */
export interface InlineApi {
  conversationId: string
  busy: boolean
  send: (text?: string) => void
}

/** 内联对话依赖。 */
export interface InlineChatDeps {
  React: ReactApi
  t: Translate
  chat: ChatClient
  /** 主动提问卡片；缺省时工位只显示工具行，不弹选择卡。 */
  questions?: QuestionsClient
  /** 非空时该入口拥有独立会话，不与首页/其他工位复用。 */
  stationKey?: string
  /** 新会话要绑定的工程工作区绝对路径；用于让模型在正确目录里读改页面。 */
  workspace?: string
  /** 文件引用、拖入与技能清单；缺省时 `@` 只有空列表。 */
  files?: FilesClient
  skills?: (conversationId?: string) => Promise<SkillCatalogView>
  /**
   * 受控草稿的读取函数（不是快照值）。
   *
   * 只在挂载时读一次；之后以组件内的本地状态为准，`onDraft` 负责跨帧持久化。
   */
  readonly readDraft: () => string
  onDraft: (value: string) => void
  /** 外部写草稿（示例卡、切换工位）时通知组件；缺省时只在挂载时读一次。 */
  subscribeDraft?: (listener: (value: string) => void) => () => void
  /** 当前会话变化时通知外层（工作区面板据此高亮当前行）。 */
  onSession?: (id: string) => void
  /** 每回合完成后回调，工位据此判断要不要建工程。 */
  onReply?: (text: string) => void
  /**
   * 工具建好工程后回调（P33）：对话侧只报"哪个工程"，切页由工位决定。
   *
   * 只有工具真正返回 `projectId` 才会触发；正文里声称建好不会跳页。
   */
  onProject?: (id: string, kind: 'ppt' | 'page' | 'card' | 'text') => void
  /** 对话框左下角的次要动作（工位页为「新建」）。 */
  onNew?: () => void
  newLabel?: string
  /** 挂载/切会话后把发送面交给外层；批注与示例卡据此直接写入本会话。 */
  onReady?: (api: InlineApi) => void
}
