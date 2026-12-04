/**
 * 画布顶栏与提示行的渲染片段（P30-4 从 `view.ts` 拆出，把文件行数拉回门限内）。
 *
 * 这里只做 createElement，不持有任何状态：状态、文案与回调全部由宿主 `createCanvasHost` 传入，
 * 类名 / data-testid 与拆分前逐字一致（`tests/unit/canvas-view.test.mjs` 锁的就是这套结构）。
 */

import { canvasBadge, shortRevision, type CanvasSaveStatus } from '../../shared/canvas-save.js'
import type { ReactApi, Translate } from '../types.js'

/** 宿主侧状态回执里这一层用到的字段。 */
export interface CanvasStatRow {
  absolute: string
  revision: string
  bytes: number
  canRevert: boolean
}

/** 切换被拦下时的提示：原因 + 目标工程。 */
export interface CanvasConfirmRow {
  error: string
  next: string | null
}

/** 保存徽标的人话时间：只到秒，顶栏放不下日期。 */
export function clockOf(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return ''
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`
}

/** 保存徽标：左边那一颗可点的胶囊，点开核对磁盘现状。 */
export function badgeRow(React: ReactApi, t: Translate, status: CanvasSaveStatus, onToggle: () => void): unknown {
  const badge = canvasBadge(status)
  return React.createElement('button', {
    type: 'button',
    className: 'dsd-canvas-badge',
    'data-tone': badge.tone,
    'data-testid': 'canvas-save-badge',
    title: status.path.length > 0 ? status.path : t('canvas.save.unboundHint'),
    onClick: onToggle,
  }, t(badge.key, { revision: shortRevision(status.revision), time: clockOf(status.at) }))
}

/** 详情行：路径、revision、字节数与「回退」。 */
export function detailRow(React: ReactApi, t: Translate, details: CanvasStatRow, onRevert: () => void): unknown {
  return React.createElement('div', { className: 'dsd-canvas-inspect' },
    React.createElement('span', { className: 'dsd-canvas-path' }, details.absolute.length > 0 ? details.absolute : t('canvas.save.unboundHint')),
    React.createElement('span', { className: 'dsd-canvas-meta' },
      `${t('canvas.inspect.revision')} ${details.revision.length > 0 ? details.revision : '—'} · ${t('canvas.inspect.bytes')} ${String(details.bytes)}`),
    React.createElement('button', {
      type: 'button',
      className: 'dsd-btn dsd-btn-quiet',
      disabled: !details.canRevert,
      onClick: onRevert,
    }, t('canvas.revert')),
  )
}

/** 「保存位置」输入行：回车应用，Esc 收起。 */
export function whereRow(
  React: ReactApi,
  t: Translate,
  where: string,
  onChange: (value: string) => void,
  actions: { apply: () => void; close: () => void },
): unknown {
  return React.createElement('div', { className: 'dsd-canvas-where' },
    React.createElement('input', {
      className: 'dsd-canvas-input',
      value: where,
      placeholder: t('canvas.wherePlaceholder'),
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      onKeyDown: (event: { key?: string }) => {
        if (event.key === 'Enter') actions.apply()
        if (event.key === 'Escape') actions.close()
      },
    }),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: actions.apply },
      t('canvas.whereApply')),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: actions.close },
      t('canvas.whereCancel')),
  )
}

/** 切换被拦下：给"重试"和"丢弃并继续"两个显式出口，不替用户做决定。 */
export function confirmRow(
  React: ReactApi,
  t: Translate,
  confirm: CanvasConfirmRow,
  actions: { retry: () => void; discard: () => void },
): unknown {
  return React.createElement('div', { className: 'dsd-canvas-confirm' },
    React.createElement('span', { className: 'dsd-canvas-note' }, `${t('canvas.switchBlocked')}${confirm.error}`),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: actions.retry },
      t('canvas.switchRetry')),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: actions.discard },
      t('canvas.switchDiscard')),
  )
}

/** 回执超时行：只说"没回执"，并把「重新载入」摆在手边。 */
export function stalledRow(React: ReactApi, t: Translate, onReload: () => void): unknown {
  return React.createElement('div', { className: 'dsd-canvas-confirm', 'data-testid': 'canvas-stalled' },
    React.createElement('span', { className: 'dsd-canvas-note' }, t('canvas.stalled')),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: onReload },
      t('canvas.reload')),
  )
}
