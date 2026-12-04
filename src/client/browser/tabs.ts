/**
 * 浏览器页签的对象模型（P26-2）。
 *
 * 只做“打开/切换/关闭/地址”四个纯变换，不认 React、DOM 与 HTTP。
 * 页签复用 `BrowserRequest` 作为页面对象：生成页、内联样例都还是同一份数据，
 * 只在外层加一个稳定 id 与手输地址，避免再造一套页面描述。
 */

import type { BrowserRequest } from './model.js'

/** 一个浏览器页签：`request` 为空表示空白新页；`manual` 是手输的外部地址。 */
export interface BrowserTab {
  id: string
  request: BrowserRequest | null
  manual: string
}

/** 空白页：没有 request、没有地址，用于“新页面”和关完最后一页后的兜底。 */
export function blankTab(id: string): BrowserTab {
  return { id, request: null, manual: '' }
}

/** 页面对象的去重键：工程页按 id/文件，样例按完整内联内容（截断会误合并相似样例）。 */
export function requestKey(request: BrowserRequest | null): string {
  if (request === null) return ''
  if (request.url !== '') return request.url
  if (request.html !== undefined) return `${request.projectId}/${request.page}/${request.html}`
  return `${request.projectId}/${request.page}`
}

/** 页签标题：手输地址优先（正在浏览它），其次页面标题，最后“新页面”。 */
export function tabTitle(tab: BrowserTab, untitled: string): string {
  if (tab.manual !== '') {
    try {
      const url = new URL(tab.manual)
      return url.host === '' ? tab.manual : url.host
    } catch {
      // 手输地址可能只是站内路径 `/foo`，URL 解析失败时原样显示更可控。
      return tab.manual
    }
  }
  if (tab.request !== null && tab.request.title.trim() !== '') return tab.request.title
  return untitled
}

/** 打开一个页面对象：同键已有页签就就地刷新，否则替换唯一空白页或追加。 */
export function openTab(tabs: BrowserTab[], request: BrowserRequest, nextId: string): { tabs: BrowserTab[]; activeId: string } {
  const key = requestKey(request)
  const found = tabs.find(tab => requestKey(tab.request) === key)
  if (found !== undefined) {
    return {
      tabs: tabs.map(tab => tab.id === found.id ? { ...tab, request, manual: '' } : tab),
      activeId: found.id,
    }
  }
  const only = tabs.length === 1 ? tabs[0] : undefined
  if (only !== undefined && only.request === null && only.manual === '') {
    return { tabs: [{ ...only, request, manual: '' }], activeId: only.id }
  }
  const id = nextId
  return { tabs: [...tabs, { id, request, manual: '' }], activeId: id }
}

/** 新增空白页：当前已是唯一空白页时不再叠加。 */
export function addTab(tabs: BrowserTab[], nextId: string): { tabs: BrowserTab[]; activeId: string } {
  const current = tabs.length === 1 ? tabs[0] : undefined
  if (current !== undefined && current.request === null && current.manual === '') {
    return { tabs, activeId: current.id }
  }
  return { tabs: [...tabs, blankTab(nextId)], activeId: nextId }
}

/** 关闭页签：至少保留一个空白页；关闭当前页时优先落到右边，没有则落到左边。 */
export function closeTab(tabs: BrowserTab[], id: string, nextId: string, activeId?: string): { tabs: BrowserTab[]; activeId: string } {
  const index = tabs.findIndex(tab => tab.id === id)
  if (index === -1) return { tabs, activeId: activeId ?? tabs[0]?.id ?? nextId }
  const rest = tabs.filter(tab => tab.id !== id)
  if (rest.length === 0) {
    const only = blankTab(nextId)
    return { tabs: [only], activeId: only.id }
  }
  // 关后台页不抢当前：只有关的是当前页签时才移动焦点。
  if (activeId !== undefined && activeId !== id && rest.some(tab => tab.id === activeId)) {
    return { tabs: rest, activeId }
  }
  const next = rest[Math.min(index, rest.length - 1)]
  return { tabs: rest, activeId: next?.id ?? nextId }
}

/** 写当前页的手输地址；传空串表示回到页面对象本身。 */
export function setManual(tabs: BrowserTab[], id: string, manual: string): BrowserTab[] {
  return tabs.map(tab => tab.id === id ? { ...tab, manual } : tab)
}
