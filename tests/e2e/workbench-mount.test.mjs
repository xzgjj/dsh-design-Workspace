/**
 * 工作台挂载关：用真 React + jsdom 把演示文稿工作台从「工程未加载」渲染到
 * 「工程已加载」，证明画面能从空态走到外壳。
 *
 * 为什么必须有这一关：工作台在 P31-C6 把 `useWbDirectApply` 挪到了
 * 「工程还没加载就早退」之后，首帧少一个 hook、拿到数据后多一个 hook，
 * React 抛 "Rendered more hooks than during the previous render."，
 * 整块区域变白、界面卡住 —— 而所有只读源码的单测都能过，因为没人真的跑 React。
 *
 * 依赖：jsdom（devDependency）+ 仓库自带的 esbuild 现场打包客户端模块。
 */

import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const OUT = join(ROOT, '.e2e', 'tmp', 'workbench-bundle.mjs')

mkdirSync(join(ROOT, '.e2e', 'tmp'), { recursive: true })

/** DOM 环境：只在第一次调用时建，之后复用。 */
function installDom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/' })
  const { window } = dom
  globalThis.window = window
  globalThis.document = window.document
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
  globalThis.HTMLElement = window.HTMLElement
  globalThis.Element = window.Element
  globalThis.Node = window.Node
  globalThis.Event = window.Event
  globalThis.MouseEvent = window.MouseEvent
  globalThis.KeyboardEvent = window.KeyboardEvent
  globalThis.getComputedStyle = window.getComputedStyle.bind(window)
  globalThis.requestAnimationFrame = callback => setTimeout(() => callback(Date.now()), 0)
  globalThis.cancelAnimationFrame = id => clearTimeout(id)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  if (globalThis.URL.createObjectURL === undefined) globalThis.URL.createObjectURL = () => 'blob:mount-test'
  if (globalThis.URL.revokeObjectURL === undefined) globalThis.URL.revokeObjectURL = () => {}
  return dom
}

installDom()

const React = (await import('react')).default
const { createRoot } = await import('react-dom/client')

/** 一次挂载的产物：容器、root、最新的 console.error 文本。 */
async function mountWorkbench() {
  await build({
    entryPoints: [join(ROOT, 'src/client/ppt/workbench.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: OUT,
    logLevel: 'silent',
  })
  const { createPptWorkbench } = await import(`${new URL(`file:///${OUT.replaceAll('\\', '/')}`).href}?v=${Date.now()}`)
  return createPptWorkbench
}

/** 一份最小可用的稿件：两页，字段与引擎 manifest 对齐。 */
function sampleProject() {
  return {
    meta: {
      id: 'des-mount01', kind: 'ppt', title: '挂载测试稿', aspect: '16:9', themeId: 'swiss', masterId: '',
      brandLocked: false, createdAt: 1, updatedAt: 2, revision: 1, slideCount: 2, source: 'blank',
    },
    deck: {
      title: '挂载测试稿', language: 'zh', theme: 'swiss',
      slides: [
        { id: 's1', layout: 'cover', title: '第一页', items: [{ text: '开场' }] },
        { id: 's2', layout: 'bullets', title: '第二页', items: [{ text: '要点' }] },
      ],
    },
  }
}

/** 测试用状态仓：只实现工作台会读的那几个字段。 */
function fakeStore() {
  const snapshot = { selectedProject: 'des-mount01', page: 'ppt', draft: '', works: [], online: true }
  return {
    get: () => snapshot,
    subscribe: () => () => {},
    setSelectedProject: () => {},
    setPage: () => {},
    setDraft: () => {},
  }
}

/** 测试用工位客户端：load 返回一个可手动放行的 Promise，用来控制"空 → 有数据"这一帧。 */
function fakeClient(project) {
  let release = () => {}
  const gate = new Promise(resolve => { release = resolve })
  const client = {
    load: () => gate.then(() => project),
    engine: async () => ({ ok: true, root: '/fake', packageVersion: '1.1.4', capabilities: {}, reason: null }),
    styles: async () => ({ available: true, themes: [], blueprints: [], templates: [], reason: null }),
    applyOps: async () => ({ revision: 2, affected: [] }),
    saveSlide: async () => ({ revision: 2 }),
    frames: async () => [],
    adopt: async () => ({ revision: 2 }),
    undo: async () => ({ revision: 2 }),
    exportDeck: async () => ({ files: [], revision: 1, quality: null }),
    preview: async () => '<html></html>',
    importPptx: async () => ({ meta: { id: 'des-import', title: '导入稿' } }),
    uploadImport: async () => ({ meta: { id: 'des-import', title: '导入稿' } }),
    enqueueExport: async () => ({ id: 'job1', state: 'queued' }),
    exportJob: async () => ({ id: 'job1', state: 'done' }),
    cancelJob: async () => ({ canceled: true }),
  }
  return { client, release: () => release() }
}

const frameResponse = { ok: true, status: 200, text: async () => '<!doctype html><html><body><section id="slide-1"></section></body></html>' }

test('工程从空到有数据：工作台不崩，先给加载态再进外壳', async () => {
  const createPptWorkbench = await mountWorkbench()
  const project = sampleProject()
  const { client, release } = fakeClient(project)
  const errors = []
  const original = console.error
  console.error = (...args) => { errors.push(args.map(item => String(item)).join(' ')) }
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  try {
    await React.act(async () => {
      root.render(React.createElement(createPptWorkbench({
        React, t: key => key, store: fakeStore(), client, fetchImpl: async () => frameResponse,
      })))
    })
    assert.match(container.textContent, /正在打开演示文稿/, '首帧必须给出可读的加载态，而不是空白')
    await React.act(async () => {
      release()
      await Promise.resolve()
      await Promise.resolve()
    })
    assert.match(container.innerHTML, /dsd-wb-host/, '数据到位后必须进到工作台外壳')
    assert.doesNotMatch(container.textContent, /正在打开演示文稿/, '加载完后不该再停在加载态')
    assert.match(container.textContent, /挂载测试稿/u, '标题来自稿件，说明数据真的进了外壳')
    assert.match(container.textContent, /第一页/u, '单页精修与幻灯片列表要拿到当前页')
    const hookError = errors.find(item => /Rendered more hooks|change in the order of Hooks/u.test(item))
    assert.equal(hookError, undefined, `渲染过程中不该出现 hooks 顺序错误：${hookError ?? ''}`)
  } finally {
    console.error = original
    await React.act(async () => { root.unmount() })
  }
})
