/**
 * 面板状态仓（订阅式）。
 *
 * 客户端不允许直接读写宿主状态，所有数据都经 `/des-design/api/*`；
 * 这里只保存"最近一次成功读取的结果"，失败一律降级为空值并保留离线态。
 */

import type { ProjectSummary, StatusView } from '../shared/contract.js'
import { API_PREFIX } from '../shared/api-paths.js'
import { defaultTab, PAGE_IDS, type PageId } from './nav.js'
import { selectionAfterPage } from './open-work.js'
import type { FetchLike, ProjectsPayload, StatusPayload } from './types.js'

export interface PanelSnapshot {
  status: StatusView | null
  online: boolean
  loading: boolean
  worksLoading: boolean
  works: ProjectSummary[]
  query: string
  draft: string
  page: PageId
  tab: Record<PageId, string>
  /** 设置抽屉是否打开。 */
  settingsOpen: boolean
  /** 设置弹窗当前页签：设置 / 默认偏好·外观 / 版本 / 状态检测 / 模型设置。 */
  settingsTab: 'general' | 'design' | 'version' | 'status' | 'model'
  /** 作品库抽屉是否打开（工位开始页的「打开」）。 */
  worksOpen: boolean
  /** 新建弹窗是否打开；放仓里而不是组件 state，重渲染不丢。 */
  newOpen: boolean
  /** 工位当前打开的工程 id；由对话计划或作品卡设置。 */
  selectedProject: string | null
}

export interface PanelStore {
  get(): PanelSnapshot
  subscribe(listener: (snapshot: PanelSnapshot) => void): () => void
  setOnline(next: boolean): void
  setQuery(value: string): void
  setDraft(value: string): void
  setPage(page: PageId): void
  setTab(page: PageId, tab: string): void
  setSettings(open: boolean): void
  setSettingsTab(tab: PanelSnapshot['settingsTab']): void
  setWorksOpen(open: boolean): void
  setNewOpen(open: boolean): void
  setSelectedProject(id: string | null): void
  /**
   * 一次跳到某工程：选中 + 切页同帧完成。
   *
   * 不能拆成 `setSelectedProject` + `setPage`：`setPage` 会按作品库清单做跨类保护，
   * 刚建好、清单还没刷新的工程会被判成"不属于这页"而被清空。
   */
  openProject?(id: string, page: PageId): void
  refresh(): Promise<void>
  loadStatus(): Promise<void>
  loadWorks(limit?: number): Promise<void>
}

const API = API_PREFIX

function initialTabs(): Record<PageId, string> {
 return Object.fromEntries(PAGE_IDS.map(id => [id, defaultTab(id) ?? ''])) as Record<PageId, string>
}

function isStatus(payload: unknown): StatusView | null {
 const body = payload as StatusPayload | null
 return body?.ok === true && body.data !== undefined ? body.data : null
}

function isProjects(payload: unknown): ProjectSummary[] {
 const body = payload as ProjectsPayload | null
 if (body?.ok !== true || body.data === undefined) return []
 return Array.isArray(body.data.items) ? body.data.items : []
}

/**
 * 创建面板状态仓。
 *
 * @param deps.fetchImpl - 宿主注入或测试注入的 fetch。
 */
export function createPanelStore(deps: { fetchImpl: FetchLike }): PanelStore {
 let snapshot: PanelSnapshot = {
  status: null,
  online: true,
  loading: true,
  worksLoading: true,
  works: [],
  query: '',
  draft: '',
  page: 'home',
  tab: initialTabs(),
  settingsOpen: false,
  settingsTab: 'general',
  worksOpen: false,
 newOpen: false,
  selectedProject: null,
 }
 const listeners = new Set<(value: PanelSnapshot) => void>()

 const emit = (patch: Partial<PanelSnapshot>): void => {
  snapshot = { ...snapshot, ...patch }
  for (const listener of listeners) listener(snapshot)
 }

 const loadStatus = async (): Promise<void> => {
  try {
   const response = await deps.fetchImpl(`${API}/status`, { cache: 'no-store' })
   emit({ status: response.ok ? isStatus(await response.json()) : null, loading: false })
  } catch {
   // 状态读取失败只表示"这次读不到"，在线与否由心跳独立判定。
   emit({ status: null, loading: false })
  }
 }

 const loadWorks = async (limit = 50): Promise<void> => {
  emit({ worksLoading: true })
  try {
   const response = await deps.fetchImpl(`${API}/projects?limit=${limit}`, { cache: 'no-store' })
   emit({ works: response.ok ? isProjects(await response.json()) : [], worksLoading: false })
  } catch {
   // 列表读不到时显示空态，不阻断页面其余部分。
   emit({ works: [], worksLoading: false })
  }
 }

 const setOnline = (next: boolean): void => {
  if (snapshot.online === next) return
  emit({ online: next })
  if (next) {
   void loadStatus()
   void loadWorks()
  }
 }

 return {
  get: () => snapshot,
  subscribe(listener) {
   listeners.add(listener)
   return () => {
    listeners.delete(listener)
   }
  },
  setOnline,
  setQuery: value => emit({ query: value }),
  setDraft: value => emit({ draft: value }),
  // 切页时守住"一页只装同类作品"：手动切到别类工位就清掉选择，避免错装。
  setPage: page => emit({ page, selectedProject: selectionAfterPage(page, snapshot.selectedProject, snapshot.works) }),
  setTab: (page, tab) => emit({ tab: { ...snapshot.tab, [page]: tab } }),
  setSettings: open => emit({ settingsOpen: open }),
  setSettingsTab: settingsTab => emit({ settingsTab }),
  setWorksOpen: worksOpen => emit({ worksOpen }),
 setNewOpen: open => emit({ newOpen: open }),
  setSelectedProject: id => emit({ selectedProject: id }),
  openProject: (id, page) => emit({ page, selectedProject: id, newOpen: false }),
  async refresh() {
   await Promise.all([loadStatus(), loadWorks()])
  },
  loadStatus,
  loadWorks,
 }
}
