/**
 * 画布工位的前端（P8）：Excalidraw 跑在独立 iframe 里。
 *
 * 为什么单独成包：Excalidraw 自身依赖 React，若混进主客户端 bundle
 * 会出现第二套 React 实例（hooks 失效）；独立 bundle 由 iframe 独占，
 * 与宿主只通过 HTTP 与 postMessage 打交道。
 */

import React from 'react'
import { createRoot } from 'react-dom/client'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'

import type { CanvasDocument } from '../shared/canvas.js'

const API = '/des-design/api/canvas'
const SAVE_DEBOUNCE_MS = 800

/** 只保留真正需要回放的 appState 字段，避免把整份运行时状态写进磁盘。 */
const APP_STATE_KEYS = ['viewBackgroundColor', 'currentItemStrokeColor', 'currentItemBackgroundColor', 'gridSize', 'zenMode', 'theme'] as const

function pickAppState(state: Record<string, unknown>): Record<string, unknown> {
  const picked: Record<string, unknown> = {}
  for (const key of APP_STATE_KEYS) if (state[key] !== undefined) picked[key] = state[key]
  return picked
}

/** 读取工程画布；失败返回空文档并在页脚提示。 */
async function load(projectId: string): Promise<{ doc: CanvasDocument; error: string }> {
  try {
    const response = await fetch(`${API}/doc/${encodeURIComponent(projectId)}`, { cache: 'no-store' })
    const body = (await response.json()) as { ok: boolean; data?: CanvasDocument; error?: { message: string } }
    if (!body.ok || body.data === undefined) return { doc: { elements: [], appState: {} }, error: body.error?.message ?? '画布读不到' }
    return { doc: body.data, error: '' }
  } catch {
    return { doc: { elements: [], appState: {} }, error: '画布读不到' }
  }
}

/** 保存画布。 */
async function save(projectId: string, doc: CanvasDocument): Promise<string> {
  try {
    const response = await fetch(`${API}/doc/${encodeURIComponent(projectId)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(doc),
    })
    const body = (await response.json()) as { ok: boolean; error?: { message: string } }
    return body.ok ? '' : (body.error?.message ?? '保存失败')
  } catch {
    return '保存失败，画布改动仍在本地'
  }
}

/** 页面根组件。 */
function App(): React.ReactElement {
  const projectId = (window as unknown as { __DSD_CANVAS_PROJECT__?: string }).__DSD_CANVAS_PROJECT__ ?? ''
  const [initial, setInitial] = React.useState<CanvasDocument | null>(null)
  const [notice, setNotice] = React.useState('')
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    if (projectId === '') {
      setNotice('缺少工程 id')
      return
    }
    void load(projectId).then(result => {
      setInitial(result.doc)
      if (result.error !== '') setNotice(result.error)
    })
  }, [projectId])

  const onChange = (elements: readonly unknown[], appState: unknown): void => {
    if (projectId === '') return
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      void save(projectId, { elements: [...elements], appState: pickAppState(appState as Record<string, unknown>) }).then(message => {
        setNotice(message === '' ? `已保存 ${new Date().toLocaleTimeString()}` : message)
      })
    }, SAVE_DEBOUNCE_MS)
  }

  if (initial === null) {
    return React.createElement('div', { style: { padding: 16, fontFamily: 'system-ui' } }, notice === '' ? '载入中…' : notice)
  }

  return React.createElement('div', { style: { height: '100%' } },
    React.createElement(Excalidraw, {
      initialData: { elements: initial.elements as never, appState: initial.appState as never, scrollToContent: true },
      onChange: onChange as never,
      langCode: 'zh-CN',
    }),
    notice === '' ? null : React.createElement('div', {
      style: {
        position: 'fixed', right: 12, bottom: 12, padding: '4px 10px',
        borderRadius: 8, background: 'rgba(0,0,0,.06)', font: '12px/1.6 system-ui', pointerEvents: 'none',
      },
    }, notice),
  )
}

const container = document.getElementById('root')
if (container !== null) createRoot(container).render(React.createElement(App))
