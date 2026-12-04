/**
 * 工位描述符表：四类工程的元数据只在这里写一次。
 *
 * 只放"是什么"，不放"怎么做"——分支逻辑仍留在各自服务里，
 * 但工位名单、载荷种类、展示名 key、导出主产物由本表统一回答。
 */

import type { ProjectKind } from './contract.js'

/** 能存载荷的工位；`ppt` 只有 deck，没有载荷。 */
export type PayloadKind = 'page' | 'card' | 'text'

export interface StationDescriptor {
  kind: ProjectKind
  /** 载荷种类；`null` 表示该工位不存工位载荷。 */
  payload: PayloadKind | null
  /** 客户端本地化 key，文案在 `client/locale-*.ts`。 */
  labelKey: string
  /** 导出主文件名；`null` 表示导出由引擎给多文件。 */
  artifact: string | null
}

export const STATIONS = [
  { kind: 'ppt', payload: null, labelKey: 'kind.ppt', artifact: null },
  { kind: 'page', payload: 'page', labelKey: 'kind.page', artifact: 'page.html' },
  { kind: 'card', payload: 'card', labelKey: 'kind.card', artifact: 'cards.html' },
  { kind: 'text', payload: 'text', labelKey: 'kind.text', artifact: 'document.md' },
] as const satisfies readonly StationDescriptor[]

const BY_KIND = new Map<ProjectKind, StationDescriptor>(STATIONS.map(row => [row.kind, row]))

/** 工位名是否合法；从 HTTP / 磁盘读进来的字符串先过这里。 */
export function isStationKind(value: unknown): value is ProjectKind {
  return typeof value === 'string' && BY_KIND.has(value as ProjectKind)
}

/** 取描述符；调用方已确认 kind 合法时用它，未知 kind 属于编程错误。 */
export function stationOf(kind: ProjectKind): StationDescriptor {
  const row = BY_KIND.get(kind)
  if (row === undefined) throw new Error(`未知工位：${kind}`)
  return row
}

/** 载荷种类是否合法；`ppt` 不在其中。 */
export function isPayloadKind(value: unknown): value is PayloadKind {
  return value === 'page' || value === 'card' || value === 'text'
}
