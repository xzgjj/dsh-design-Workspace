/**
 * 键盘：⌘K 搜索作品、⌘N 新建演示文稿、⌘1–4 切四个工位、Esc 清空搜索。
 *
 * 只在 `main` 面板可见时挂载；卸载时移除监听，避免多面板抢键。
 */

import type { PageId } from './nav.js'
import type { PanelStore } from './store.js'

const STATION_PAGES: Record<string, PageId> = { '1': 'ppt', '2': 'page', '3': 'card', '4': 'text' }

function isTypingTarget(target: unknown): boolean {
 const tag = (target as { tagName?: string } | null)?.tagName
 return tag === 'INPUT' || tag === 'TEXTAREA'
}

/**
 * 安装键盘监听。
 *
 * @param store - 面板状态仓（负责切页与清空查询）。
 * @param doc - 宿主 document；测试可传最小 stub。
 * @returns 移除监听的函数。
 */
export function installShortcuts(store: PanelStore, doc: Document): () => void {
 if (typeof doc.addEventListener !== 'function') return () => {}
 const focusSearch = (): void => {
  globalThis.setTimeout(() => doc.getElementById('dsd-search')?.focus(), 0)
 }
 const onKeyDown = (event: KeyboardEvent): void => {
  const key = event.key
  const withModifier = event.metaKey || event.ctrlKey
  if (withModifier && key.toLowerCase() === 'k') {
   event.preventDefault()
   if (store.get().page !== 'works') store.setPage('works')
   focusSearch()
   return
  }
  if (withModifier && key.toLowerCase() === 'n') {
   event.preventDefault()
   store.setPage('ppt')
   return
  }
  if (key === 'Escape') {
   store.setQuery('')
   return
  }
  if (withModifier) return
  if (isTypingTarget(event.target)) return
  const target = STATION_PAGES[key]
  if (target !== undefined) store.setPage(target)
 }
 doc.addEventListener('keydown', onKeyDown)
 return () => doc.removeEventListener('keydown', onKeyDown)
}
