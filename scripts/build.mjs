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
