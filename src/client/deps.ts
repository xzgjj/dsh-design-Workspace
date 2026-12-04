/**
 * 客户端外壳的公共依赖：面板、工位页与各工位共用同一组"宿主能力"。
 *
 * 把这组字段收敛到一处，新增一项能力（例如预览页签）只改这里，
 * 不必在每个页面的 deps 接口里各写一遍。
 */

import type { StationClient } from './station/client.js'
import type { PptClient } from './ppt/client.js'
import type { ChatClient } from './conversation/chat-client.js'
import type { SessionsClient } from './conversation/sessions.js'
import type { PanelStore } from './store.js'
import type { ReactApi, Translate } from './types.js'
import type { FetchLike } from './types.js'

/** 在宿主右侧栏打开预览页签；没有右侧栏时返回 false。 */
export type OpenPreview = (request: { projectId: string; page?: string; title?: string; url?: string; html?: string }) => boolean

export interface WorkbenchDeps {
 React: ReactApi
 t: Translate
 store: PanelStore
 /** 绑定过接收者的 fetch：批注读写直接用它，避免再复制一份客户端。 */
 fetchImpl: FetchLike
 ppt: PptClient
 station: StationClient
 /** 工位内联对话用它；缺省时工位仍可用"新建/打开"，只是不能就地对话。 */
 chat?: ChatClient
 /** 会话/工作区客户端：导出对话框的"选目录"与工位会话共用。 */
 sessions?: SessionsClient
 openPreview?: OpenPreview
}
