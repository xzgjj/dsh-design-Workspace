#!/usr/bin/env node
/**
 * drawai 画布 bundle 的构建：把 vendor 的源按 drawai 自己的做法拼成单文件 factory，
 * 再由 esbuild 打包成 iframe 独占的 IIFE（`lib/canvas-drawai.js`）。
 *
 * 为什么不直接用 drawai 的 `tools/build.mjs`：
 *  1. 它把 client 与注册入口焊在同一个 bundle，`apply(ctx)` 会往 DSH 左/右栏注册；
 *     本工位只要画布本体，不能出现第二个入口；
 *  2. 它自带 `__ModuleLoader__` 外壳，依赖 DSH 的模块表；这里只需要 `react` 一个依赖。
 *
 * 白名单改动只有三处（见 `docs/P19-需求对齐-drawai画布独立化.md` §5）：
 *  W-1 工具条裁剪：在挂载层做（不改字节）；
 *  W-2 数据通道：把 `SAVE_ENDPOINT` 的字面量换成本插件的网关地址；
 *  W-3 模块入口：body 末尾追加 `__canvas` / `__setClient` 两个导出，不调用 `apply`。
 * 其余 vendor 文件逐字节一致，`tests/ci/vendor-drawai.test.mjs` 用 MANIFEST 哈希守护。
 */

import { readFileSync } from 'node:fs'
import { build } from 'esbuild'

const VENDOR = 'src/vendor/drawai'
const KERNEL = `${VENDOR}/client/style-kernel.js`
const INDENT = '    '
const CLIENT_BODY_START = '/* drawai-style-kernel'
const CLIENT_SOURCE_START = "const React = require('react')"

/** 端点的唯一一处改写（W-2）。身份是路径，不再拼工程 id。 */
const SAVE_ENDPOINT_SOURCE = "const SAVE_ENDPOINT = '/drawai/api/save'"
const SAVE_ENDPOINT_TARGET = "const SAVE_ENDPOINT = '/des-design/api/canvas/drawai/save'"

/**
 * 上游缺陷的定点修正（F 系列）：只改装配层这一行，`src/vendor/drawai/**` 字节不动。
 *
 * 每条都断言"锚点存在 + 命中恰好一次"：上游一旦修好或改了结构，构建必须失败让人复查，
 * 而不是静默改两处、或者改了个不存在的字符串还以为修好了。
 */
const VENDOR_FIXES = [
  {
    id: 'F-1',
    // dsh-drawai 0.4.9 client/client.js:14756 —— ref 声明叫 nameInputRef（:8431），
    // 新建面板却写成 setNameInputRef（未声明标识符）。ESM 严格模式下点「文件 → 新建画布…」
    // 立刻抛 `ReferenceError: setNameInputRef is not defined`，suggest 探名那步整体短路：
    // 用户看到的是"点了没反应"，默认名也永远停在 untitled。
    before: 'setNameInputRef.current = null',
    after: 'nameInputRef.current = null',
    anchor: 'const nameInputRef = React.useRef(null)',
  },
]

/** 按 F 系列逐条打补丁；任何一条对不上就构建失败。 */
function applyVendorFixes(body) {
  let text = body
  for (const fix of VENDOR_FIXES) {
    if (!text.includes(fix.anchor)) {
      throw new Error(`${fix.id} 的锚点不存在，上游结构已变：${fix.anchor.slice(0, 40)}`)
    }
    const hits = text.split(fix.before).length - 1
    if (hits !== 1) throw new Error(`${fix.id} 的替换点命中 ${hits} 次（应为 1）：${fix.before}`)
    text = text.replace(fix.before, fix.after)
  }
  return text
}

function normalizeNewlines(text) {
  return text.replace(/\r\n/g, '\n')
}

function read(path) {
  return normalizeNewlines(readFileSync(path, 'utf8'))
}

/** 去掉内核末尾的 `export { ... }`（内联进 factory 后 export 是语法错误）。 */
function kernelBody() {
  const text = read(KERNEL).replace(/\s+$/, '')
  const kept = []
  let skipping = false
  for (const line of text.split('\n')) {
    if (!skipping && line.startsWith('export')) {
      skipping = !line.trimEnd().endsWith('}')
      continue
    }
    if (skipping) {
      if (line.trimEnd().endsWith('}')) skipping = false
      continue
    }
    kept.push(line)
  }
  return kept.join('\n').replace(/\s+$/, '')
}

/** 内核尾部的符号表（单源，不手抄）。 */
function kernelExports() {
  const matches = read(KERNEL).match(/^export\s*\{([\s\S]*?)\}/gm)
  if (matches === null) throw new Error('vendor/drawai 的 style-kernel 缺少 export {} 列表')
  const match = /^export\s*\{([\s\S]*?)\}/m.exec(matches[matches.length - 1])
  return match[1]
    .split(',')
    .map(name => name.trim())
    .filter(name => name.length > 0)
}

/** 内核内联成命名空间：客户端与内核有同名符号，平铺会重复声明。 */
function kernelInline() {
  const body = kernelBody().split('\n').map(line => (line.length > 0 ? `  ${line}` : line)).join('\n')
  return [
    `${CLIENT_BODY_START} —— 构建时内联；包成命名空间以免与本地同名冲突。 */`,
    'const styleKernel = (function () {',
    body,
    `  return { ${kernelExports().join(', ')} }`,
    '})()',
  ].join('\n')
}

/** 正交路由（libavoid）内联：与宿主导出用同一套判据。 */
function routingInline() {
  const vendor = ['libavoid.min.js', 'libavoid-routing.js']
    .map(file => read(`${VENDOR}/client/routing/vendor/${file}`))
    .join('\n')
  const adapter = read(`${VENDOR}/client/routing/router.js`)
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, '')
  return (
    '\nconst routingCore = (() => {\nconst routingKernel = styleKernel\n' +
    'const {routingModeOf, styleGet, stylePatch, jettyFromStyle} = routingKernel\n' +
    adapter +
    '\nreturn {createOrthogonalRouter, routingBoxes, storedRoute, validRoute, affectedRoutes}\n})()\n' +
    'let privateRoutingRuntime\nfunction getRoutingRuntime() {\nif (!privateRoutingRuntime) {\nconst globalThis = {}\n' +
    '// drawai-routing-vendor-start\n' + vendor + '\n// drawai-routing-vendor-end\n' +
    'privateRoutingRuntime = globalThis\n}\nreturn privateRoutingRuntime\n}\n' +
    'const routingEngine = routingCore.createOrthogonalRouter(getRoutingRuntime)\n'
  )
}

/**
 * W-1 工具条裁剪：把非画布能力的入口从渲染源里去掉（不做 DOM 事后隐藏，避免闪一下再消失）。
 *
 * 每条替换都带命中次数断言：上游一改结构就构建失败，而不是"静默少裁一项"。
 */
const RAIL_CUTS = [
  // 视频节点入口（纯绘图边界，见 P19 §8 D3）。
  ["  { family: 'video', shape: 'video', label: '视频', icon: 'video' },\n", ''],
  // 音频节点入口。
  ["    chips.push(railIconButton('rail-audio','audio',placeTool==='audio','音频：添加音效、音乐或旁白节点',()=>{setPlaceTool('audio');setPlaceEdgeKind(null);setMenu(null)},null))\n", ''],
  // 镜头卡库 / 整片风格库：生成类能力。
  ["    chips.push(railIconButton('rail-shotcards', 'shotcards', !!shotLibrary, '镜头卡库：搜索样式并添加到画布', () => setShotLibrary({}), null))\n", ''],
  ["    chips.push(railIconButton('rail-mgstyles', 'mgstyles', !!mgLibrary, '整片风格库：一条片子选一种 MG 视觉语言', () => setMgLibrary({}), null))\n", ''],
]

function cutRail(body) {
  let text = body
  for (const [before, after] of RAIL_CUTS) {
    const hits = text.split(before).length - 1
    if (hits !== 1) throw new Error(`工具条裁剪点命中 ${hits} 次（应为 1）：${before.trim().slice(0, 40)}`)
    text = text.replace(before, after)
  }
  // 后台任务按钮：带 `marginTop:auto` 的分隔线 + 按钮，整块一起去掉。
  const tasksStart = "    const activeTaskCount = backgroundDrawingJobs.concat(videoExportJobs, motionJobs).filter((job) =>"
  const tasksEnd = "}, activeTaskCount > 99 ? '99+' : activeTaskCount) : null))\n"
  const start = text.indexOf(tasksStart)
  const end = start < 0 ? -1 : text.indexOf(tasksEnd, start)
  if (start < 0 || end < 0) throw new Error('工具条裁剪点找不到后台任务按钮块（上游结构已变）')
  text = text.slice(0, start) + text.slice(end + tasksEnd.length)
  return text
}

/** 单文件 factory 的 body；顺序照 drawai，换的只有文件位置。 */
function composeBody() {
  const source = read(`${VENDOR}/client/client.js`).replace(/\s+$/, '')
  const cut = source.indexOf(CLIENT_SOURCE_START)
  if (cut < 0) throw new Error('vendor/drawai 的 client.js 找不到入口行 const React = require(…)')
  const body = source.slice(cut)

  const player = read(`${VENDOR}/client/video-player.js`).replace(/^export \{[^\n]+\}\s*$/m, '')
  const sessions = read(`${VENDOR}/client/canvas-sessions.js`).replace(/^export \{[^\n]+\}\s*$/m, '')
  const timing = read(`${VENDOR}/client/performance-metrics.js`).replace(/^export /gm, '')
  const queue = read(`${VENDOR}/client/drawing-queue.js`).replace(/^export /gm, '')
  const patches = read(`${VENDOR}/client/task-patches.js`).split('export function applyTaskPatches')[1]
  if (patches === undefined) throw new Error('vendor/drawai 的 task-patches.js 结构变了')
  const documentCore = read(`${VENDOR}/client/document-core.js`).replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const commands = read(`${VENDOR}/client/document-commands.js`).replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const shotCatalog = JSON.parse(read(`${VENDOR}/client/data/shotcraft-catalog.json`))
  const cards = shotCatalog.cards.map(({ id, category, summary }) => ({ id, category, summary }))
  const shotCore = read(`${VENDOR}/client/shotcard-core.js`).replace(/^export /gm, '')
  const mgCore = read(`${VENDOR}/client/mgstyle-core.js`).replace(/^import .*$/gm, '').replace(/^export /gm, '')
  const mgCatalogJson = read(`${VENDOR}/client/data/mgstyles-catalog.json`)
  const motion =
    'const catalog = ' + JSON.stringify(cards).replaceAll('`', '\\u0060') + ';\n' +
    'const shotCatalog = ' + JSON.stringify(shotCatalog).replaceAll(String.fromCharCode(96), '\\u0060') + ';\n' +
    shotCore + '\n' +
    'const mgCatalog = ' + mgCatalogJson.replaceAll('`', '\\u0060') + ';\n' + mgCore + '\n' +
    read(`${VENDOR}/client/motion-core.js`).replace(/^import .*$/gm, '').replace(/^export /gm, '')

  return (
    kernelInline() + routingInline() +
    '\nconst motionCore = (() => {\n' + motion + '\nreturn { catalog, shotCatalog, mgCatalog, resolveShotStyle, searchShotCards, isShotCardNode, shotCardData, shotCardSelections, resolveMgStyle, searchMgStyles, isMgStyleNode, mgStyleData, mgStyleSelection, MOTION_ROLES, isAudioNode, audioNodeData, audioNodeSettings, validateAudioTimeline, motionSettings, isMotionNode, motionNodeData, bindMotionReference, motionReferenceEdges, motionReferenceRole, motionInput, motionInputKey, assertMotionEditable, validateMotionPlan, applyMotionResult }\n})()\n' +
    '\nconst documentCore = (() => {\nconst normalizeDrawioDoc = styleKernel.normalizeDrawioDoc\n' + documentCore + '\nreturn { cloneDocument, emptyDocument, normalizeDocument, documentTransaction }\n})()\n' +
    commands.replaceAll('documentTransaction(current,', 'documentCore.documentTransaction(current,') +
    '\nconst documentCommands = createDocumentCommands({ mutate: (draft, command) => command.mutate(draft) })\n' +
    '\n\nfunction applyTaskPatches' + patches + '\n\n' + timing + '\n\n' + queue +
    '\nconst drawingQueue = createDrawingQueue()\n\nconst canvasSessions = (() => {\n' + sessions +
    '\nreturn createCanvasSessionStore({ onClose: (sessionId, path) => drawingQueue.closeScope(sessionId, path), onDispose: () => drawingQueue.dispose(), onApplied: (id) => drawingQueue.applied(id), onSaved: (id) => drawingQueue.saved(id), onRestore: (id) => drawingQueue.restore(id) })\n})()\n\nconst videoPlayer = (() => {\n' + player +
    '\nreturn { createVideoController, VideoSurface, VideoControls, VideoPreview }\n})()\n\n' +
    read(`${VENDOR}/client/background-task-panel.js`) + '\n' +
    read(`${VENDOR}/client/audio-panel.js`) + '\n' +
    read(`${VENDOR}/client/motion-panel.js`) + '\n' +
    read(`${VENDOR}/client/shotcard-panel.js`) + '\n' +
    read(`${VENDOR}/client/mgstyle-panel.js`) + '\n' +
    read(`${VENDOR}/client/table-node.js`) + '\n\n' + body
  )
}

/**
 * 挂载层：只提供 React 与网关地址，不注册任何插槽（W-3）。
 *
 * 保存桥（P29）在这里装配：它在 `__setClient` 之前接管 `client.timeout` 与
 * `window.fetch` 的保存通道，vendor 源码一行不改（哈希守护照旧）。
 */
function wrapper(body) {
  return `import React from 'react'
import { createRoot } from 'react-dom/client'
import { attachSaveBridgeLifecycle, createSaveBridge } from './src/canvas-drawai/save-bridge.js'
import { CANVAS_READY, CANVAS_SAVE_ENDPOINT } from './src/shared/canvas-save.js'

const __factory = (require) => {
  const module = { exports: {} }
  const exports = module.exports
${body}
  exports.__canvas = { CanvasBody, CSS }
  exports.__setClient = (value) => { client = value }
  return module.exports
}

const __mod = __factory((name) => {
  if (name === 'react') return React
  throw new Error('drawai 画布：未声明的依赖 ' + name)
})

const __canvas = __mod.__canvas
const __style = document.createElement('style')
__style.setAttribute('data-plugin', 'des-design/canvas-drawai')
__style.textContent = __canvas.CSS
document.head.appendChild(__style)

// 目标路径与所属工程由宿主页面注入；空串表示"还没有文档"，画布显示新建/打开的空态。
const __target = (window && window.__DSD_CANVAS_TARGET__) || ''
const __project = (window && window.__DSD_CANVAS_PROJECT__) || ''

// 先拿住原始 fetch，再换成"只观察保存端点"的那条通道：其余请求逐字节直通。
const __rawFetch = window.fetch.bind(window)
const __bridge = createSaveBridge({
  endpoint: CANVAS_SAVE_ENDPOINT,
  post: (message) => {
    if (window.parent !== window) window.parent.postMessage(message, window.location.origin)
  },
  fetchImpl: (input, init) => __rawFetch(input, init),
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle),
})
__bridge.setTarget({ path: __target, projectId: __project })
window.fetch = (input, init) => __bridge.fetch(String(input), init)
attachSaveBridgeLifecycle(__bridge, window)
if (window.parent !== window) window.parent.postMessage({ type: CANVAS_READY }, window.location.origin)

// 只实现画布真正用到的那几个：防抖定时器与 interval；不注入 ctx，避免把 DSH 概念拖进来。
__mod.__setClient({
  timeout(fn, ms) { return __bridge.timeout(fn, ms) },
  interval(fn, ms) { const id = setInterval(fn, ms); return () => clearInterval(id) },
  get() { return undefined },
})

const __root = document.getElementById('root')
const __address = __target === '' ? '' : 'dsh-resource://file/' + encodeURI(__target)
if (__root !== null) {
  createRoot(__root).render(
    React.createElement(__canvas.CanvasBody, {
      sessionId: 'des-design-canvas',
      useTabInfo: () => (__address === ''
        ? { tab: { navigation: { address: '' }, contentId: '' } }
        : { tab: { navigation: { address: __address }, contentId: __address } }),
    }),
  )
}

`
}

/**
 * 生成 `lib/canvas-drawai.js`。
 *
 * @returns {Promise<void>} 构建完成。
 */
export async function buildDrawaiCanvas() {
  const body = cutRail(composeBody())
  const occurrences = body.split(SAVE_ENDPOINT_SOURCE).length - 1
  if (occurrences !== 1) throw new Error(`drawai 画布的保存端点应出现 1 次，实际 ${occurrences} 次（上游结构已变）`)
  const fixed = applyVendorFixes(body.replace(SAVE_ENDPOINT_SOURCE, SAVE_ENDPOINT_TARGET))
  await build({
    stdin: { contents: wrapper(fixed), resolveDir: '.', loader: 'ts', sourcefile: 'canvas-drawai.entry.ts' },
    outfile: 'lib/canvas-drawai.js',
    bundle: true,
    sourcemap: false,
    logLevel: 'info',
    legalComments: 'none',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    // 不压缩：画布要靠源码级排查，体积由 `check-numbers` 记录，不做隐性优化。
    minify: false,
  })
}
