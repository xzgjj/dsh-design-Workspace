/**
 * 作品 → 工作区的唯一导航入口（P26）。
 *
 * 原则：一个作品只有一种打开方式 —— 切到它所属的工作区，由工作台按自身形态
 * 展示与调整；作品库不再另设"详情/设置"页。所有入口（作品库、最近作品、
 * 抽屉、新建后回跳）都调这里，避免各自拼一套状态。
 */

import type { ProjectKind, ProjectSummary } from '../shared/contract.js'
import type { PanelStore } from './store.js'

/** 有工作台的工位集合；其余页面（首页/作品库）不参与"打开作品"。 */
const STATIONS: readonly string[] = ['ppt', 'page', 'card', 'text']

/**
 * 切页后该保留哪个选中作品。
 *
 * 手动点左侧导航切到别类工位时，旧作品不属于这一页，必须清掉选择，
 * 否则会把"网页作品"塞进演示文稿工作台。
 *
 * @param page - 目标页面 id。
 * @param selectedId - 当前选中的作品 id。
 * @param works - 已知作品摘要（用于判断 kind）。
 */
export function selectionAfterPage(page: string, selectedId: string | null, works: ReadonlyArray<Pick<ProjectSummary, 'id' | 'kind'>>): string | null {
  if (selectedId === null) return null
  if (!STATIONS.includes(page)) return selectedId
  const work = works.find(item => item.id === selectedId)
  return work !== undefined && work.kind !== page ? null : selectedId
}

export interface OpenWorkStore {
  setSelectedProject(id: string | null): void
  setPage(page: ProjectKind): void
  /** 新入口：选中与切页同帧完成；老仓实现没有这个方法时退回两步调用。 */
  openProject?(id: string, page: ProjectKind): void
}

/**
 * 打开一份作品：选中 → 切到对应工位。
 *
 * 顺序不能反：先选中再切页，store 的跨类保护才能看到"同 kind"而保留选择。
 * 仓提供 `openProject` 时优先用它 —— 新建刚落地、清单还没刷新时，
 * 两步调用会被跨类保护清空选择，这正是"新建后进不去"的老问题。
 *
 * @param store - 页面状态仓。
 * @param work - 作品摘要（只要求 id 与 kind）。
 */
export function openWork(store: OpenWorkStore, work: Pick<ProjectSummary, 'id' | 'kind'>): void {
  if (store.openProject !== undefined) {
    store.openProject(work.id, work.kind)
    return
  }
  store.setSelectedProject(work.id)
  store.setPage(work.kind)
}

/**
 * 工作区目录 → 工程 id。
 *
 * 工作区面板里的会话会带回绝对目录；只有 `.../projects/des-<id>` 属于作品，
 * 公共 `workspaces/page` 等目录返回 null（表示回到网页首页）。
 *
 * @param path - 会话 `workspace` 字段（Windows 反斜杠或 Unix 斜杠都可）。
 */
export function projectIdOfWorkspace(path: string): string | null {
 const normalized = path.replaceAll('\\', '/').replace(/\/+$/u, '')
 const match = /\/projects\/(des-[a-z0-9]+)$/u.exec(normalized)
 return match?.[1] ?? null
}
