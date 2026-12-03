/**
 * Markdown 渲染入口。
 *
 * 解析器复用 vendor 的纯函数（`parseMarkdown` / `parseInline`），渲染留给本插件；
 * 这样正文样式与设计域一致，又不必把 vendor 的 React 组件拉进来。
 */

export { parseInline, parseMarkdown } from '../../vendor/rea/client/markdown.js'
export type { InlineToken, MarkdownBlock } from '../../vendor/rea/client/markdown.js'
