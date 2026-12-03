/**
 * 画布工位（P19）：iframe 里跑 drawai 画布，铺满整个工位。
 *
 * 三条硬约束：
 * 1. 点开就是画布 —— 不做右栏 tab，不套说明文案，空态由画布自己给；
 * 2. 画布只占剩余空间 —— 顶栏压到 30px，说明行只在出错时出现，其余高度全给 iframe；
 * 3. 保存位置直接填绝对路径 —— 不依赖宿主目录选择器，填完重建 iframe 让新文件落到新目录。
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

/** 保存位置的读写地址：GET 读当前 root，POST `{dir}` 换目录。 */
const ROOT_ENDPOINT = '/des-design/api/canvas/drawai/root'

/** 读当前保存位置；读不到返回空串，让用户自己填。 */
async function fetchRoot(): Promise<string> {
  try {
    const response = await fetch(ROOT_ENDPOINT)
    const payload = await response.json() as { ok?: boolean; data?: { root?: string } }
    return payload.ok === true && typeof payload.data?.root === 'string' ? payload.data.root : ''
  } catch {
    return ''
  }
}

/** 换保存位置；成功回空串，失败回一句话错误（原样展示给用户）。 */
async function pushRoot(dir: string): Promise<string> {
  if (dir.length === 0) return 'need-path'
  try {
    const response = await fetch(ROOT_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ dir }),
    })
    const payload = await response.json() as { ok?: boolean; error?: { message?: string } }
    return payload.ok === true ? '' : (payload.error?.message ?? 'fail')
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/** 「保存位置」输入行：绝对路径直填，回车应用，Esc 退出。 */
function renderWhereRow(deps: CanvasDeps, value: string, onChange: (next: string) => unknown,
  onApply: () => unknown, onClose: () => unknown): unknown {
  const React = deps.React
  return React.createElement('div', { className: 'dsd-canvas-where' },
    React.createElement('input', {
      className: 'dsd-canvas-input',
      value,
      placeholder: deps.t('canvas.wherePlaceholder'),
      onChange: (event: { target: { value: string } }) => onChange(event.target.value),
      onKeyDown: (event: { key?: string }) => {
        if (event.key === 'Enter') onApply()
        if (event.key === 'Escape') onClose()
      },
    }),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-primary', onClick: onApply },
      deps.t('canvas.whereApply')),
    React.createElement('button', { type: 'button', className: 'dsd-btn dsd-btn-quiet', onClick: onClose },
      deps.t('canvas.whereCancel')),
  )
}

/** 构建画布工位组件。 */
export function createCanvasWorkbench(deps: CanvasDeps): () => unknown {
  const React = deps.React
  return function CanvasWorkbench(): unknown {
    const snapshot = deps.store.get()
    const projectId = snapshot.selectedProject
    const [nonce, setNonce] = React.useState(0)
    const [whereOpen, setWhereOpen] = React.useState(false)
    const [where, setWhere] = React.useState('')
    const [note, setNote] = React.useState('')

    const openWhere = async (): Promise<void> => {
      setWhereOpen(true)
      setWhere(await fetchRoot())
    }

    const closeWhere = (): void => {
      setWhereOpen(false)
      setNote('')
    }

    const applyWhere = async (): Promise<void> => {
      const failure = await pushRoot(where.trim())
      if (failure === 'need-path') {
        setNote(deps.t('canvas.whereNeedPath'))
        return
      }
      if (failure === 'fail') {
        setNote(deps.t('canvas.whereFail'))
        return
      }
      if (failure.length > 0) {
        setNote(failure)
        return
      }
      closeWhere()
      setNonce(value => value + 1)
    }

    return React.createElement('div', { className: 'dsd-canvas-stage' },
      React.createElement('div', { className: 'dsd-canvas-bar' },
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => void openWhere(),
          title: deps.t('canvas.whereHint'),
        }, deps.t('canvas.where')),
        React.createElement('button', {
          type: 'button',
          className: 'dsd-btn dsd-btn-quiet',
          onClick: () => setNonce(value => value + 1),
        }, deps.t('canvas.reload')),
      ),
      whereOpen
        ? renderWhereRow(deps, where, setWhere, () => void applyWhere(), closeWhere)
        : null,
      note.length === 0 ? null : React.createElement('p', { className: 'dsd-canvas-note' }, note),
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
