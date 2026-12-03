/**
 * 工位版式档案：每个工位一套独立比例，后续视觉细化也只改这里。
 *
 * 只描述“怎么排”，不碰会话、工作区或进程状态；对话隔离由
 * `conversation/registry` 与 `station/workspace` 各自负责。
 */

import type { ProjectKind } from '../../shared/contract.js'

export interface StationProfile {
  key: ProjectKind
  /** 开始页两栏比例；单列工位只留一列对话。 */
  columns: string
  /** 内容最大宽度；`none` 表示跟随窗口。 */
  maxWidth: string
  /** 对话默认停靠位置，目前四个工位都在下方。 */
  chatDock: 'bottom'
  /** 右侧「新建」栏：PPT 保留，网页/卡片/文字当前不需要。 */
  rail: 'side' | 'none'
  /** 该工位默认工作区目录名；宿主会落到 dataDir/workspaces/<key>。 */
  workspaceKey: ProjectKind
}

/** PPT 依截图蓝线约 7:3；其余三个工位去掉右栏，各自居中对话，宽度也各自独立。 */
const PROFILES: Record<ProjectKind, StationProfile> = {
  ppt: { key: 'ppt', columns: 'minmax(0, 7fr) minmax(0, 3fr)', maxWidth: 'none', chatDock: 'bottom', rail: 'side', workspaceKey: 'ppt' },
  page: { key: 'page', columns: 'minmax(0, 1fr)', maxWidth: '980px', chatDock: 'bottom', rail: 'none', workspaceKey: 'page' },
  card: { key: 'card', columns: 'minmax(0, 1fr)', maxWidth: '900px', chatDock: 'bottom', rail: 'none', workspaceKey: 'card' },
  text: { key: 'text', columns: 'minmax(0, 1fr)', maxWidth: '860px', chatDock: 'bottom', rail: 'none', workspaceKey: 'text' },
}

/** 取工位档案；调用方不改返回值。 */
export function stationProfile(kind: ProjectKind): StationProfile {
  return PROFILES[kind]
}
