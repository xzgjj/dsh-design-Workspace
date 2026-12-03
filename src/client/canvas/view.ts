/**
 * 画布工位（P19）：iframe 里跑 drawai 画布。
 *
 * 画布不再"必须跟着工程走"：没选工程也能直接新建（画布页显示新建/打开空态），
 * 有工程时默认打开该工程的画布。这里只负责摆放 iframe、给刷新入口、给保存位置入口。
 */

import type { PanelStore } from '../store.js'
import type { ReactApi, Translate } from '../types.js'

/** 画布页签的依赖。 */
export interface CanvasDeps {
  React: ReactApi
  t: Translate
  store: PanelStore
}

/** 内置画布（Excalidraw）的 iframe 地址，保留给已有工程回看。 */
export function canvasSrc(projectId: string): string {
  return `/des-design/api/canvas/page?projectId=${encodeURIComponent(projectId)}`
}

/** drawai 画布页：带工程就打开工程画布；不带工程就是空画布（可新建/打开）。 */
export function drawaiCanvasSrc(projectId: string | null): string {
  const base = '/des-design/api/canvas/drawai/page'
  return projectId === null ? base : `${base}?projectId=${encodeURIComponent(projectId)}`
}

/** 保存位置的读写地址。 */
export const CANVAS_ROOT_ENDPOINT = '/des-design/api/canvas/drawai/root'

/** 构建画布工位组件。 */
export function createCanvasWorkbench(deps: CanvasDeps): () => unknown {
  const React = deps.React
  return function CanvasWorkbench(): unknown {
    const snapshot = deps.store.get()
    const projectId = snapshot.selectedProject
    const [nonce, setNonce] = React.useState(0)
    const [where, setWhere] = React.useState('')

    const pickWhere = async (): Promise<void> => {
      try {
        const response = await fetch(CANVAS_ROOT_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        })
        const payload = await response.json() as { ok?: boolean; data?: { root?: string }; error?: { message?: string } }
        if (payload.ok === true && typeof payload.data?.root === 'string') {
          setWhere(payload.data.root)
          setNonce(value => value + 1)
          return
        }
        setWhere(payload.error?.message ?? '选择保存位置失败')
      } catch (error) {
        setWhere(error instanceof Error ? error.message : String(error))
      }
    }

    return React.createElement('div', { className: 'dsd-canvas-stage' },
      React.createElement('div', { className: 'dsd-canvas-bar' },
        React.createElement('span', { className: 'dsd-canvas-title' }, deps.t('canvas.title')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => void pickWhere(),
          title: deps.t('canvas.whereHint'),
        }, deps.t('canvas.where')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => setNonce(value => value + 1),
        }, deps.t('canvas.reload')),
      ),
      React.createElement('p', { className: 'dsd-stage-note' },
        where.length === 0 ? deps.t('canvas.drawai') : `${deps.t('canvas.whereHint')} ${where}`),
      React.createElement('iframe', {
        key: `${projectId ?? 'new'}:${String(nonce)}`,
        className: 'dsd-canvas-frame',
        src: drawaiCanvasSrc(projectId),
        title: deps.t('canvas.title'),
        'data-testid': 'canvas-frame',
      }),
    )
  }
}
