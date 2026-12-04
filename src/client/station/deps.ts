/** 三工位页的依赖面：视图、保存、停靠列与动作模块共用这一份声明。 */

import type { FetchLike, ReactApi, Translate } from '../types.js'
import type { PanelStore } from '../store.js'
import type { ChatClient } from '../conversation/chat-client.js'
import type { SessionsClient } from '../conversation/sessions.js'
import type { OpenPreview } from '../deps.js'
import type { StationClient } from './client.js'

export interface StationDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 client: StationClient
 kind: 'page' | 'card' | 'text'
 /** 批注读写走宿主 fetch；与工位客户端同一份绑定了接收者的实现。 */
 fetchImpl: FetchLike
 /** 宿主右侧栏的浏览器页签（备通道）；停靠列阅读器不依赖它。 */
 openPreview?: OpenPreview
 /** 工位内联对话：缺省时只显示编辑区，不出「对话」按钮。 */
 chat?: ChatClient
 /** 导出对话框的"选目录"。 */
 sessions?: SessionsClient
}
