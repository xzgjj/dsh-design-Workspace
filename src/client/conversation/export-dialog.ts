/**
 * 导出地点对话框：所有工位共用。
 *
 * 只收集"导出到哪"：目录输入 + 系统选目录 + 取消/确认。
 * 目录留空 = 走工程默认 `<projectDir>/exports`，与宿主旧行为一致。
 * 宿主负责绝对路径与 UNC 校验；这里不做二次推断。
 */

import { readPrefs } from '../design-prefs.js'
import type { ReactApi, Translate } from '../types.js'

/** 对话框依赖。 */
export interface ExportDialogDeps {
  React: ReactApi
  t: Translate
}

/** 对话框属性。 */
export interface ExportDialogProps {
  title: string
  /** 将要导出的产物说明（文件名或"每页 HTML + index"）。 */
  items: string[]
  busy: boolean
  /** 打开系统选目录；取消返回 null。 */
  pick: (defaultPath: string) => Promise<string | null>
  onCancel: () => void
  onConfirm: (dest: string) => void
}

/**
 * 创建对话框组件（只创建一次，避免输入框重挂）。
 *
 * @param deps - React 与翻译。
 */
export function createExportDialog(deps: ExportDialogDeps): unknown {
  const React = deps.React
  return function ExportDialog(props: ExportDialogProps): unknown {
    const [dir, setDir] = React.useState(readPrefs().exportDir)
    React.useEffect(() => {
      const win = globalThis.window
      if (typeof win?.addEventListener !== 'function') return
      const onKey = (event: { key?: string }): void => {
        if (event.key === 'Escape') props.onCancel()
      }
      win.addEventListener('keydown', onKey, true)
      return () => win.removeEventListener('keydown', onKey, true)
    }, [])
    const choose = (): void => {
      void (async () => {
        const picked = await props.pick(dir).catch(() => null)
        if (picked !== null) setDir(picked)
      })()
    }
    return React.createElement(
      'div',
      {
        className: 'dsdc-modal-mask',
        onPointerDown: (event: { target: unknown; currentTarget: unknown }) => {
          if (event.target === event.currentTarget) props.onCancel()
        },
      },
      React.createElement(
        'div',
        { className: 'dsdc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title },
        React.createElement('div', { className: 'dsdc-modal-head' },
          React.createElement('h3', null, props.title),
          React.createElement('button', { type: 'button', className: 'dsdc-modal-close', 'aria-label': deps.t('settings.close'), onClick: props.onCancel }, '×')),
        React.createElement('p', { className: 'dsdc-modal-hint' }, deps.t('export.dialog.hint')),
        React.createElement('ul', { className: 'dsdc-modal-items' }, ...props.items.map(item => React.createElement('li', { key: item }, item))),
        React.createElement('div', { className: 'dsdc-modal-path' },
          React.createElement('input', {
            className: 'dsdc-ws-search',
            value: dir,
            placeholder: deps.t('export.dialog.placeholder'),
            'aria-label': deps.t('export.dialog.placeholder'),
            onChange: (event: unknown) => setDir((event as { target: { value: string } }).target.value),
          }),
          React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: choose }, deps.t('export.dialog.pick'))),
        React.createElement('p', { className: 'dsdc-modal-note' }, deps.t('export.dialog.note')),
        React.createElement('div', { className: 'dsdc-modal-foot' },
          React.createElement('button', { type: 'button', className: 'dsdc-ws-menu-item', onClick: props.onCancel }, deps.t('export.dialog.cancel')),
          React.createElement('button', {
            type: 'button',
            className: 'dsdc-btn',
            'data-primary': 'true',
            disabled: props.busy,
            onClick: () => props.onConfirm(dir.trim()),
          }, props.busy ? deps.t('export.dialog.busy') : deps.t('export.dialog.confirm'))),
      ),
    )
  }
}

/** 导出的产物清单（对话框里给用户看"会导出什么"）。 */
export function exportItemsOf(kind: 'ppt' | 'page' | 'card' | 'text'): string[] {
  if (kind === 'ppt') return ['deck.html', 'deck.pptx', 'deck.json']
  if (kind === 'page') return ['page-<id>.html', 'index.html']
  if (kind === 'card') return ['cards.html']
  return ['document.md']
}
