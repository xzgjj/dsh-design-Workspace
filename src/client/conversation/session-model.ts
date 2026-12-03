/**
 * 会话清单的纯投影（工作区分组、空草稿折叠、标题/轮数展示）。
 *
 * 语义与宿主 REA 工作区抽屉保持一致（同名的分组建模函数），
 * 但不依赖宿主 UI：那边是 React 组件模块，整块拖进来会把上百 KB 的组件与
 * 样式一起塞进本插件 bundle。这里只保留"分组顺序"这一条契约，并用单测锁住。
 */

/** 一条会话摘要（只保留面板需要的字段）。 */
export interface SessionSummary {
  id: string
  title: string
  workspace: string
  turnCount: number
  pinned: boolean
  archived: boolean
  updatedAt: number
}

/** 一个工作区分组。 */
export interface SessionGroup {
  /** 完整目录路径；空分组用 `未分组`。 */
  workspace: string
  /** 只用于展示的末级目录名。 */
  name: string
  items: SessionSummary[]
}

/** 未分组桶的固定键，与宿主 `UNGROUPED` 一致。 */
export const UNGROUPED = '未分组'

/** 取工作区的末级目录名；空路径与未分组桶都显示「未分组」。 */
export function workspaceName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/u, '').trim()
  if (trimmed === '' || trimmed === UNGROUPED) return UNGROUPED
  const cut = trimmed.replaceAll('\\', '/').split('/').pop()
  return cut === undefined || cut === '' ? trimmed : cut
}

/**
 * 按工作区分组，显式空分组也保留（用户刚添加目录时不该"消失"）。
 *
 * @param items - 会话摘要。
 * @param workspaces - 宿主声明的全部工作区路径，决定分组顺序。
 */
export function groupSessions(items: SessionSummary[], workspaces: string[] = []): SessionGroup[] {
  const order: string[] = []
  const groups = new Map<string, SessionSummary[]>()
  const keyOf = (value: string): string => (value.trim() === '' ? UNGROUPED : value)
  for (const workspace of workspaces) {
    const key = keyOf(workspace)
    if (groups.has(key)) continue
    groups.set(key, [])
    order.push(key)
  }
  for (const item of items) {
    const key = keyOf(item.workspace)
    if (!groups.has(key)) {
      groups.set(key, [])
      order.push(key)
    }
    groups.get(key)?.push(item)
  }
  return order.map(workspace => ({ workspace, name: workspaceName(workspace), items: groups.get(workspace) ?? [] }))
}

/**
 * 只保留一条未使用的「新对话」草稿。
 *
 * 连点「新对话」会堆出多条空会话；只有当前打开的那条（或最新一条）留下来。
 *
 * @param items - 会话摘要。
 * @param activeId - 当前打开的会话 id。
 */
export function collapseDrafts(items: SessionSummary[], activeId = ''): SessionSummary[] {
  const drafts = items.filter(item => item.turnCount === 0 && item.title === '新对话' && !item.archived)
  if (drafts.length <= 1) return items
  const keep = drafts.find(item => item.id === activeId) ?? [...drafts].sort((left, right) => right.updatedAt - left.updatedAt)[0]
  if (keep === undefined) return items
  return items.filter(item => !(item.turnCount === 0 && item.title === '新对话' && !item.archived) || item.id === keep.id)
}

/** 会话行副标题：轮数与状态，不拼接工作区（分组标题已经表达了）。 */
export function sessionMeta(item: SessionSummary): string {
  const parts = [`${item.turnCount} 轮`]
  if (item.pinned) parts.push('已置顶')
  if (item.archived) parts.push('已归档')
  return parts.join(' · ')
}
