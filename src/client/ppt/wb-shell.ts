/**
 * 融合工作台的骨架：左对话轨 320px + 右侧页签工作台（占剩余面积）。
 *
 * 布局是硬约束（P27）：对话不做抽屉、不再抢画布；页签固定在一条 44px 的横栏，
 * 切换只换内容，不重建对话，也不重置滚动位置。
 */

import type { ReactApi } from '../types.js'

export type WbTab = 'content' | 'style' | 'check' | 'rehearse' | 'data'

const WB_TABS: Array<{ id: WbTab; label: string; hint: string }> = [
  { id: 'content', label: '内容编辑', hint: '灯箱胶片 + 单页精修 + 双击改字' },
  { id: 'style', label: '风格与母版', hint: '主题、母版、密度与工作区自定义风格' },
  { id: 'check', label: '视觉检查', hint: '超字数、空槽、图表数据等导出前体检' },
  { id: 'rehearse', label: '演练', hint: '按页计时、备注跟手、键盘翻页' },
  { id: 'data', label: '数据与推演', hint: '图表数据编辑与情景投影' },
]

export interface WbShellContext {
  React: ReactApi
  title: string
  revision: number
  engineOk: boolean | null
  notice: string
  busy: boolean
  tab: WbTab
  setTab: (tab: WbTab) => void
  onBack: () => void
  onUndo: () => void
  onExport: () => void
  onRefresh: () => void
  /** 打开「导入旧稿」路径条。 */
  onImportOpen: () => void
  /** 非空时在页签上方立冲突横幅；点按钮刷新重试。 */
  conflict: string
  onConflictRetry: () => void
  /** 导入条元素；关闭时传 null，不占位。 */
  importBar: unknown
  /** 应用方式：直接应用 / 预览确认。 */
  applyMode: 'preview' | 'direct'
  onToggleMode: () => void
  /** 左轨内容（对话或空态提示）。 */
  rail: unknown
  body: unknown
}

function tabBar(React: ReactApi, context: WbShellContext): unknown {
  return React.createElement('nav', { className: 'dsd-wb-tabs', role: 'tablist', 'aria-label': '工作台页签' },
    ...WB_TABS.map(tab => React.createElement('button', {
      key: tab.id,
      type: 'button',
      role: 'tab',
      className: 'dsd-wb-tab',
      'data-active': String(context.tab === tab.id),
      'aria-selected': String(context.tab === tab.id),
      title: tab.hint,
      onClick: () => context.setTab(tab.id),
    }, tab.label)),
  )
}

function badge(React: ReactApi, context: WbShellContext): unknown {
  const label = context.engineOk === null ? '引擎探测中' : context.engineOk ? '引擎已就绪' : '引擎未接通'
  return React.createElement('span', { className: 'dsd-wb-badge', 'data-ok': String(context.engineOk === true) }, label)
}

/**
 * 组合整页。
 *
 * @param context - 文案、页签状态与两端内容。
 */
export function wbShell(context: WbShellContext): unknown {
  const { React } = context
  const el = React.createElement
  return el('div', { className: 'dsd-wb', 'data-busy': String(context.busy), 'data-tab': context.tab },
    el('aside', { className: 'dsd-wb-rail', 'aria-label': '对话与约束' }, context.rail),
    el('section', { className: 'dsd-wb-main' },
      el('header', { className: 'dsd-wb-bar' },
        el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onBack }, '作品库'),
        el('strong', { className: 'dsd-wb-title' }, context.title),
        el('span', { className: 'dsd-wb-rev' }, `R${context.revision}`),
        badge(React, context),
        context.notice === '' ? null : el('span', { className: 'dsd-wb-notice', role: 'status' }, context.notice),
        el('div', { className: 'dsd-wb-actions' },
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onImportOpen }, '导入旧稿'),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onRefresh }, '刷新画面'),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', disabled: context.busy, onClick: context.onUndo }, '撤销'),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', 'aria-label': '切换应用方式', onClick: context.onToggleMode }, context.applyMode === 'direct' ? '直接应用' : '预览确认'),
          el('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', disabled: context.busy, onClick: context.onExport }, '导出'),
        ),
      ),
      context.importBar,
      context.conflict === ''
        ? null
        : el('div', { className: 'dsd-wb-conflict', role: 'alert' },
            el('span', { className: 'dsd-wb-conflict-text' }, context.conflict),
            el('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: context.onConflictRetry }, '刷新并重试'),
          ),
      tabBar(React, context),
      el('div', { className: 'dsd-wb-body' }, context.body),
    ),
  )
}
