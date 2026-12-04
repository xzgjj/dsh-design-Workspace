#!/usr/bin/env node
/**
 * 桥进程入口（`lib/bridge.js`）：MCP 客户端 spawn 的就是这个文件。
 *
 * 无参数时默认 `serve`，这样客户端只写 `command + [entry]` 也能起来；
 * 其余参数原样交给 `runBridge`。顶层只调用一次 `main()`，不留副作用。
 */

import { resolveConfig } from './host/config.js'
import { serveArgv, runBridge } from './cli/bridge.js'

async function main(): Promise<number> {
  const argv = process.argv.slice(2)
  const dataDir = resolveConfig(undefined).dataDir
  return runBridge(serveArgv(argv), dataDir, { entryPath: process.argv[1] ?? '' })
}

main().then(code => process.exit(code)).catch(error => {
  console.error(`[des-design bridge] ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
