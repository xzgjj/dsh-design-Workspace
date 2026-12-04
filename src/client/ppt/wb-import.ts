/**
 * 导入旧稿（P27-6）：工作台里的 `.pptx → 工程` 入口。
 *
 * 只做一行路径 + 确认，不弹二级窗；导入成功后由工作台切到新工程，
 * 这里不碰路由，避免把"打开哪个工程"的决定散到两个地方。
 */

import type { ReactApi } from '../types.js'
import type { WbImport } from './wb-hooks.js'

export interface WbImportBarContext {
  React: ReactApi
  state: WbImport
}

/**
 * 顶部导入条；`state.open=false` 时调用方不渲染。
 *
 * @param context - React 与导入状态。
 */
export function importBar(context: WbImportBarContext): unknown {
  const el = context.React.createElement
  const { state } = context
  return el('div', { className: 'dsd-wb-import', role: 'group', 'aria-label': '导入旧稿' },
    el('span', { className: 'dsd-wb-import-label' }, '旧稿路径'),
    el('input', {
      className: 'dsd-wb-pick-input',
      value: state.path,
      placeholder: 'C:/Users/me/Desktop/旧汇报.pptx',
      'aria-label': '旧稿 .pptx 路径',
      disabled: state.busy,
      onChange: (event: Record<string, unknown>) => state.setPath(String((event.target as { value?: string } | undefined)?.value ?? '')),
    }),
    el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: state.busy || state.path.trim() === '', onClick: state.submit }, state.busy ? '导入中…' : '导入并打开'),
    el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: state.busy, onClick: state.close }, '取消'),
    state.error === '' ? null : el('span', { className: 'dsd-wb-import-error', role: 'alert' }, state.error),
  )
}
