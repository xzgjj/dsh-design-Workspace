#!/usr/bin/env node
/**
 * 生成/校验 vendor 清单（`src/vendor/drawai/MANIFEST.json`）。
 *
 * 用途：证明"复制进来的源码没被顺手改过"。
 * 白名单改动（W-1/W-2/W-3）不落在 vendor 文件里，而落在 `scripts/vendor-drawai/build-canvas.mjs`，
 * 所以 vendor 目录下每个文件都应该是逐字节一致——这个测试就是守这一条。
 */

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = 'src/vendor/drawai'
const MANIFEST = join(ROOT, 'MANIFEST.json')

/** 上游来源（本机只读参考，不改它）。 */
const UPSTREAM = {
  plugin: 'dsh-drawai',
  version: '0.4.9',
  license: 'MIT',
  root: 'D:\\dsh\\plugins\\dsh-drawai',
}

/** 递归列出要守护的文件（排除清单文件自身与生成物）。 */
export function listVendorFiles(root = ROOT) {
  const out = []
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      const info = statSync(full)
      if (info.isDirectory()) walk(full)
      // `canvas-format.d.ts` 是本插件写的类型契约，不是 vendor 源码，不入清单。
      else if (name !== 'MANIFEST.json' && !name.endsWith('.d.ts')) out.push(relative(root, full).split(sep).join('/'))
    }
  }
  walk(root)
  return out.sort()
}

/** 单个文件的指纹。 */
function digest(file) {
  const bytes = readFileSync(file)
  return { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }
}

/** 生成清单对象（时间戳不写进文件，避免每次构建都变）。 */
export function buildManifest() {
  const files = listVendorFiles().map(path => ({ path, ...digest(join(ROOT, path)) }))
  return {
    upstream: UPSTREAM,
    whitelist: [
      {
        id: 'W-1',
        where: 'scripts/vendor-drawai/build-canvas.mjs#cutRail',
        what: '去掉视频/音频/镜头卡/风格库/后台任务入口（纯绘图边界，P19 §8 D3）',
        touchesVendor: false,
      },
      {
        id: 'W-2',
        where: 'scripts/vendor-drawai/build-canvas.mjs#SAVE_ENDPOINT_TARGET',
        what: '数据通道指向 /des-design/api/canvas/drawai/save，并把工程 id 拼进查询串',
        touchesVendor: false,
      },
      {
        id: 'W-3',
        where: 'scripts/vendor-drawai/build-canvas.mjs#wrapper',
        what: '只导出 CanvasBody / CSS / setClient，不调用 apply(ctx)、不注册任何插槽',
        touchesVendor: false,
      },
      {
        id: 'F-1',
        where: 'scripts/vendor-drawai/build-canvas.mjs#VENDOR_FIXES',
        what: '上游 0.4.9 拼写缺陷定点修正：setNameInputRef → nameInputRef（新建画布点下去即 ReferenceError）',
        touchesVendor: false,
      },
    ],
    files,
  }
}

/** 校验当前 vendor 与清单是否一致；返回差异列表（空数组 = 一致）。 */
export function verifyManifest() {
  const expected = JSON.parse(readFileSync(MANIFEST, 'utf8'))
  const problems = []
  const files = listVendorFiles()
  const expectedPaths = new Set(expected.files.map(entry => entry.path))
  for (const path of files) {
    if (!expectedPaths.has(path)) problems.push(`${path}: 清单外的新文件`)
  }
  for (const entry of expected.files) {
    if (!files.includes(entry.path)) {
      problems.push(`${entry.path}: 清单里有但文件不在`)
      continue
    }
    const actual = digest(join(ROOT, entry.path))
    if (actual.sha256 !== entry.sha256) problems.push(`${entry.path}: 内容变了（${entry.sha256} → ${actual.sha256}）`)
  }
  return problems
}

if (process.argv[1] !== undefined && process.argv[1].endsWith('manifest.mjs')) {
  const manifest = buildManifest()
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  console.log(`已写入 ${MANIFEST}：${String(manifest.files.length)} 个文件`)
}
