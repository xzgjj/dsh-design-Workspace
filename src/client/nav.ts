/**
 * 页面导航模型：左侧一栏的页面清单 + 每个页面顶部的子标签。
 *
 * 页面顺序就是视觉顺序；`tabs` 为空表示该页没有顶部切换（首页只有对话）。
 */

import type { IconName } from './icons.js'

export const PAGE_IDS = ['home', 'works', 'ppt', 'page', 'card', 'text', 'canvas'] as const

export type PageId = (typeof PAGE_IDS)[number]

export interface PageTab {
  id: string
  labelKey: string
}

export interface PageDef {
  id: PageId
  labelKey: string
  icon: IconName
  group: 'main' | 'station'
  tabs: PageTab[]
}

function tabSet(prefix: string, ids: readonly string[]): PageTab[] {
  return ids.map(id => ({ id, labelKey: `${prefix}.${id}` }))
}

const WORK_TABS = tabSet('tab.works', ['all', 'ppt', 'page', 'card', 'text'])
const STAGE_TABS = tabSet('tab.stage', ['start', 'templates', 'files'])
const SIMPLE_STAGE_TABS = STAGE_TABS.slice(0, 2)
const TEXT_TABS = tabSet('tab.text', ['rewrite', 'tone'])

type PageRow = [PageId, string, IconName, PageTab[]]

/** 左侧导航与顶部标签的唯一数据源；`home`/`works` 属于主区，其余是工位。 */
const ROWS: readonly PageRow[] = [
  ['home', 'nav.home', 'home', []],
  ['works', 'nav.works', 'works', WORK_TABS],
  ['ppt', 'nav.ppt', 'deck', STAGE_TABS],
  ['page', 'nav.page', 'page', SIMPLE_STAGE_TABS],
  ['card', 'nav.card', 'card', SIMPLE_STAGE_TABS],
  ['text', 'nav.text', 'text', TEXT_TABS],
  ['canvas', 'nav.canvas', 'page', SIMPLE_STAGE_TABS],
]

export const PAGES: readonly PageDef[] = ROWS.map(([id, labelKey, icon, tabs]) => ({
  id,
  labelKey,
  icon,
  group: id === 'home' || id === 'works' ? 'main' : 'station',
  tabs,
}))

/** 按 id 取页面定义；调用方保证 id 来自 `PAGE_IDS`。 */
export function findPage(id: PageId): PageDef {
  const page = PAGES.find(item => item.id === id)
  return page ?? (PAGES[0] as PageDef)
}

/** 取页面默认子标签；没有标签时返回 null。 */
export function defaultTab(id: PageId): string | null {
  return findPage(id).tabs[0]?.id ?? null
}
