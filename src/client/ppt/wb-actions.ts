/**
 * 页签动作工厂：每个回调只做一件事，组装层直接 spread。
 *
 * 这样写的另一个原因：动作一旦在组件里内联，同一条 op 会被复制到多处；
 * 集中后"新建 / 复制 / 删除 / 移页 / 换版式"只有一个出处。
 */

import type { Aspect } from '../../shared/contract.js'
import type { Op } from '../../shared/contract.js'
import type { ContentCallbacks } from './wb-assemble.js'

export type ApplyOps = (ops: Array<Record<string, unknown>>, message: string, slideId?: string) => Promise<void>

function op(value: Op): Record<string, unknown> {
  return value as unknown as Record<string, unknown>
}

/**
 * 内容页的新增/复制/删除/移页/换版式。
 *
 * @param apply - op 事务出口。
 * @param selectedId - 当前页 id，空串表示还没选中。
 * @param total - 现有页数，用于禁止删到底。
 * @param notify - 不构成 op 的提示（例如只剩一页）。
 */
export function contentCallbacks(apply: ApplyOps, selectedId: string, total: number, notify: (text: string) => void): Omit<ContentCallbacks, 'commitPick' | 'cancelPick' | 'onFrameLoad'> {
  return {
    onAdd: () => void apply([{ type: 'insert-slide', after: selectedId, slide: { id: `s${Date.now().toString(36)}`, layout: 'bullets', title: '新页' } }], '已新建一页', selectedId),
    onDuplicate: () => void apply([{ type: 'duplicate-slide', slideId: selectedId }], '已复制本页', selectedId),
    onDelete: () => {
      if (total <= 1) { notify('只剩一页，不能删'); return }
      void apply([{ type: 'delete-slide', slideId: selectedId }], '已删除本页')
    },
    onMove: (to: number) => void apply([{ type: 'move-slide', slideId: selectedId, toIndex: Math.max(0, Math.min(total - 1, to)) }], '已调整页序', selectedId),
    onLayout: (layout: string) => void apply([{ type: 'set-layout', slideId: selectedId, layout }], `版式已改为 ${layout}`, selectedId),
  }
}

/** 主题、母版、画幅：三条 deck 级 op。 */
export function styleCallbacks(apply: ApplyOps): { onTheme: (id: string) => void; onMaster: (id: string) => void; onAspect: (aspect: Aspect) => void } {
  return {
    onTheme: id => void apply([op({ type: 'set-theme', themeId: id, scope: 'deck' })], '主题已切换'),
    onMaster: id => { if (id.trim() !== '') void apply([op({ type: 'set-master', masterId: id.trim(), scope: 'deck' })], '母版已切换') },
    onAspect: aspect => void apply([op({ type: 'set-aspect', aspect })], `画幅已改为 ${aspect}`),
  }
}
