#!/usr/bin/env node
/**
 * 构建入口：两趟 esbuild。
 *   host   -> lib/host/index.js（Node ESM，node:* 外置）
 *   client -> lib/client.js    （浏览器 IIFE，调用 window.__ModuleLoader__）
 */
import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'

const shared = {
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  legalComments: 'none',
}

await mkdir('lib/host', { recursive: true })

await build({
  ...shared,
  entryPoints: ['src/host/index.ts'],
  outfile: 'lib/host/index.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/cli/index.ts'],
  outfile: 'lib/cli.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/client/entry.ts'],
  outfile: 'lib/client.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
})

// 客户端里可单测的纯逻辑单独出 Node ESM，测试不必启动 IIFE bundle。
await build({
  ...shared,
  entryPoints: ['src/client/conversation/prefix.ts'],
  outfile: 'lib/conversation-prefix.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/client/web/register.ts'],
  outfile: 'lib/web-preview.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/client/web/preview-tab.ts'],
  outfile: 'lib/web-preview-tab.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})
