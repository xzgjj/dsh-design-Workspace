/**
 * 工位版式档案：每个工位一套独立比例，后续视觉细化也只改这里。
 *
 * 只描述“怎么排”，不碰会话、工作区或进程状态；对话隔离由
 * `conversation/registry` 与 `station/workspace` 各自负责。
 */

import type { ProjectKind } from '../../shared/contract.js'

export interface StationProfile {
  key: ProjectKind
  /** 开始页两栏比例；左栏放对话，右栏放新建。 */
  columns: string
  /** 内容最大宽度；`none` 表示跟随窗口。 */
  maxWidth: string
  /** 对话默认停靠位置，目前四个工位都在下方。 */
  chatDock: 'bottom'
  /** 该工位默认工作区目录名；宿主会落到 dataDir/workspaces/<key>。 */
  workspaceKey: ProjectKind
}

/** 依据截图蓝线位置定的初值：PPT 约 7:3，其余先按独立档位占位，逐个再调。 */
const PROFILES: Record<ProjectKind, StationProfile> = {
  ppt: { key: 'ppt', columns: 'minmax(0, 7fr) minmax(0, 3fr)', maxWidth: 'none', chatDock: 'bottom', workspaceKey: 'ppt' },
  page: { key: 'page', columns: 'minmax(0, 11fr) minmax(0, 9fr)', maxWidth: '1180px', chatDock: 'bottom', workspaceKey: 'page' },
  card: { key: 'card', columns: 'minmax(0, 3fr) minmax(0, 2fr)', maxWidth: '1180px', chatDock: 'bottom', workspaceKey: 'card' },
  text: { key: 'text', columns: 'minmax(0, 3fr) minmax(0, 2fr)', maxWidth: '1180px', chatDock: 'bottom', workspaceKey: 'text' },
}

/** 取工位档案；调用方不改返回值。 */
export function stationProfile(kind: ProjectKind): StationProfile {
  return PROFILES[kind]
}
