/**
 * 接入片段（snippet）。
 *
 * 只生成、不写别人的配置文件：写 MCP 客户端配置等于改变用户其他工具的状态，
 * 不符合"启停只改 profile 层"的边界。用户复制到哪里由他自己决定。
 *
 * 三条硬约束都写进生成逻辑：
 * 1. `command` 用当前进程的 node 绝对路径，不依赖 PATH；
 * 2. `--data-dir` 显式传给子进程，避免环境漂移导致"会话在另一个数据目录"；
 * 3. 含空格的路径一律加引号。
 */

import type { BridgeSnippetView } from '../../shared/bridge.js'

/** 宿主跑在 Electron 里时 `process.execPath` 是 App 本身，不能直接给 MCP 客户端当 node。 */
function nodeCommand(value: string): string {
  const base = value.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  return base.includes('electron') || base.includes('harness') ? 'node' : value
}

export interface SnippetInput {
  /** 当前运行插件的 node 可执行文件。 */
  node: string
  /** `lib/bridge.js` 绝对路径。 */
  entry: string
  /** 数据目录绝对路径。 */
  dataDir: string
}

function quote(value: string): string {
  return /\s/.test(value) ? `"${value}"` : value
}

/**
 * 生成 MCP 客户端 JSON 与两行 CLI 命令。
 *
 * @param input - node / 入口 / 数据目录的绝对路径。
 */
export function buildSnippet(input: SnippetInput): BridgeSnippetView {
  const node = nodeCommand(input.node)
  const args = [input.entry, 'serve', '--stdio', '--data-dir', input.dataDir]
  const json = JSON.stringify(
    { mcpServers: { 'des-design': { command: node, args } } },
    null,
    2,
  )
  const ps1 = [
    `node ${quote(input.entry)} doctor --json --data-dir ${quote(input.dataDir)}`,
    `node ${quote(input.entry)} call des_design_info --json --data-dir ${quote(input.dataDir)}`,
  ].join('\n')
  return { json, ps1, args, node, entry: input.entry, dataDir: input.dataDir }
}
