/**
 * 画布工位（P8）：iframe 里跑 Excalidraw。
 *
 * 画布引擎单独打包（`lib/canvas.js`），由 `/des-design/api/canvas/page` 直出；
 * 这里只负责把 iframe 放进工位、给出刷新入口，并把"没选工程"的提示交给调用方。
 */

import type { PanelStore } from '../store.js'
import type { ReactApi, Translate } from '../types.js'

/** 画布页签的依赖。 */
export interface CanvasDeps {
  React: ReactApi
  t: Translate
  store: PanelStore
}

/** 画布页的 iframe 地址；工程 id 由调用方保证来自 store。 */
export function canvasSrc(projectId: string): string {
  return `/des-design/api/canvas/page?projectId=${encodeURIComponent(projectId)}`
}

/** drawai 画布页（P19）：点开即画布，不再经过右侧栏标签。 */
export function drawaiCanvasSrc(projectId: string): string {
  return `/des-design/api/canvas/drawai/page?projectId=${encodeURIComponent(projectId)}`
}

/** 构建画布工位组件。 */
export function createCanvasWorkbench(deps: CanvasDeps): () => unknown {
  const React = deps.React
  return function CanvasWorkbench(): unknown {
    const snapshot = deps.store.get()
    const projectId = snapshot.selectedProject
    const [nonce, setNonce] = React.useState(0)

    if (projectId === null) {
      return React.createElement('div', { className: 'dsd-page dsd-page-stage' },
        React.createElement('p', { className: 'dsd-stage-body' }, deps.t('canvas.pick')),
        React.createElement('p', { className: 'dsd-stage-note' }, deps.t('canvas.drawai')),
      )
    }

    return React.createElement('div', { className: 'dsd-canvas-stage' },
      React.createElement('div', { className: 'dsd-canvas-bar' },
        React.createElement('span', { className: 'dsd-canvas-title' }, deps.t('canvas.title')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => setNonce(value => value + 1),
        }, deps.t('canvas.reload')),
      ),
      React.createElement('p', { className: 'dsd-stage-note' }, deps.t('canvas.drawai')),
      React.createElement('iframe', {
        key: `${projectId}:${String(nonce)}`,
        className: 'dsd-canvas-frame',
        src: drawaiCanvasSrc(projectId),
        title: deps.t('canvas.title'),
        'data-testid': 'canvas-frame',
      }),
    )
  }
}
