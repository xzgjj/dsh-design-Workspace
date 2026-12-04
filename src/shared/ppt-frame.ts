/**
 * 预览画面的桥注入（纯字符串处理）。
 *
 * 工作台右侧的 16:9 画面来自引擎的 `deck.html`。直接 iframe 它是只读的、点一下会跳出
 * `#slide-N` 深链；这里在页尾补一段最小桥：告诉宿主"我在第几页、点到哪块文字"，
 * 宿主据此发 `edits`。桥脚本由宿主路由提供，注入只加一行 `script`，不改引擎产物本身，
 * 所以 `artifacts.html` 的 sha256 仍是引擎那一版。
 */

import { apiPath } from './api-paths.js'

/** 桥脚本路径；与 `docs/CONTRACT.md` 的 `ppt01` 路由表同源。 */
export const FRAME_BRIDGE_SRC = apiPath('/ppt01/bridge.js')

/** 幂等标记：重复注入时直接返回原文。 */
const MARKER = 'data-dsd-ppt-bridge'

const DECK_ID_SAFE = /[^A-Za-z0-9_-]/g

export interface FrameBridgeOptions {
  /** 稿 id，写进桥的属性，用于核对"这一帧是哪一稿"。 */
  deckId?: string
  /** 只读帧：不允许在画面上改字（分享/对比预览用）。 */
  readOnly?: boolean
  /** 覆盖桥脚本地址（测试与离线包用）。 */
  src?: string
  /** 直接内联脚本全文：blob: 文档里拿不到同源模块，内联最稳。 */
  js?: string
}

function escapeAttr(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * 注入桥。
 *
 * @param html - 引擎产出的 `deck.html` 全文。
 * @param options - 稿 id、只读开关、桥地址。
 * @returns 注入后的 HTML；已注入过则原样返回。
 */
export function injectFrameBridge(html: string, options: FrameBridgeOptions = {}): string {
  if (html.includes(MARKER)) return html
  const src = options.src ?? FRAME_BRIDGE_SRC
  const deckId = (options.deckId ?? '').replace(DECK_ID_SAFE, '').slice(0, 64)
  const inline = options.js !== undefined && options.js !== ''
  const attrs = inline ? [`${MARKER}`, `data-readonly="${options.readOnly === true ? 'true' : 'false'}"`] : [`${MARKER}`, `src="${escapeAttr(src)}"`, 'defer', `data-readonly="${options.readOnly === true ? 'true' : 'false'}"`]
  if (deckId !== '') attrs.push(`data-deck-id="${escapeAttr(deckId)}"`)
  const body = inline ? options.js!.replaceAll('</script', '<\/script') : ''
  const tag = `<script ${attrs.join(' ')}>${body}</script>`
  const at = html.toLowerCase().lastIndexOf('</body>')
  if (at === -1) return `${html}${tag}`
  return `${html.slice(0, at)}${tag}${html.slice(at)}`
}

/** 帧地址：`#slide-N` 是引擎自带的深链，N 从 1 起，越界由引擎自己夹。 */
export function frameHash(slideIndex: number | null | undefined): string {
  if (slideIndex === undefined || slideIndex === null) return ''
  const n = Math.trunc(slideIndex)
  return n >= 1 ? `#slide-${n}` : ''
}

/**
 * 拼帧 URL。
 *
 * @param projectId - 稿 id（会做 URL 编码，非法字符在服务端被拒）。
 * @param slideIndex - 1 起的页序号；`null` 表示不定位。
 * @param options - `apiPrefix` 便于测试与反向代理；`version` 用于破缓存。
 */
export function frameUrl(projectId: string, slideIndex: number | null = null, options: { apiPrefix?: string; version?: string } = {}): string {
  const prefix = options.apiPrefix ?? apiPath('/ppt01')
  const query = options.version === undefined || options.version === '' ? '' : `?v=${encodeURIComponent(options.version)}`
  return `${prefix}/projects/${encodeURIComponent(projectId)}/frames${query}${frameHash(slideIndex)}`
}
