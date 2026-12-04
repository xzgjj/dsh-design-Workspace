/**
 * 浏览器页签条（P26-2）：画在 dock 列头“浏览器”右侧。
 *
 * 只负责把页签对象排成 UI：当前页高亮，每页一个关闭 ×，末尾一个新增 ＋。
 * 关闭与新增都通过端口回给 `browser-dock`；本文件不持状态、不认 HTTP。
 */

import type { ReactApi, Translate } from '../types.js'
import { tabTitle, type BrowserTab } from './tabs.js'

/** 页签条依赖：页签列表、当前页与三个动作。 */
export interface BrowserTabsDeps {
  h: ReactApi['createElement']
  t: Translate
  tabs: BrowserTab[]
  activeId: string
  onPick: (id: string) => void
  onClose: (id: string) => void
  onNew: () => void
}

/** 一页签：标题按钮 + 独立关闭按钮，避免按钮套按钮。 */
function tabNode(deps: BrowserTabsDeps, tab: BrowserTab): unknown {
  const { h, t } = deps
  const active = tab.id === deps.activeId
  return h('div', {
    key: tab.id,
    className: 'dsd-browser-tab',
    'data-active': String(active),
  },
    h('button', {
      type: 'button',
      className: 'dsd-browser-tab-pick',
      role: 'tab',
      'aria-selected': String(active),
      title: tabTitle(tab, t('browser.tab.new')),
      onClick: () => deps.onPick(tab.id),
    }, tabTitle(tab, t('browser.tab.new'))),
    h('button', {
      type: 'button',
      className: 'dsd-browser-tab-close',
      title: t('browser.tab.close'),
      'aria-label': `${t('browser.tab.close')} ${tabTitle(tab, t('browser.tab.new'))}`,
      onClick: () => deps.onClose(tab.id),
    }, '×'),
  )
}

/** 页签条：列表可横向滚动，末尾固定新增。 */
export function renderBrowserTabs(deps: BrowserTabsDeps): unknown {
  const { h, t } = deps
  return h('div', {
    className: 'dsd-browser-tabs',
    role: 'tablist',
    'aria-label': t('browser.tab.list'),
  },
    h('div', { className: 'dsd-browser-tab-scroll' }, ...deps.tabs.map(tab => tabNode(deps, tab))),
    h('button', {
      type: 'button',
      className: 'dsd-browser-tab-new',
      title: t('browser.tab.new'),
      'aria-label': t('browser.tab.new'),
      onClick: deps.onNew,
    }, '＋'),
  )
}
