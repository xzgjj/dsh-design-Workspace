/**
 * 官方示例索引与资产读取（只读，不接受任意路径）。
 *
 * 示例是随包发布的静态元数据；P1 只给目录，不复制文件。资产按 sha256 内容寻址，
 * `GET /assets/:sha` 只接受 64 位十六进制，目录内找不到就 `ASSET_MISSING`。
 */

import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { ExampleEntry } from '../../shared/contract.js'
import { DesDesignError } from '../errors.js'

const SHA256 = /^[a-f0-9]{64}$/

const EXAMPLES: readonly ExampleEntry[] = [
  { id: 'ex-quarterly', title: '季度业务复盘', kind: 'ppt', summary: '12 页，数据页 + 结论页', slides: 12, aspect: '16:9', themeId: 'swiss', tags: ['复盘', '数据'] },
  { id: 'ex-launch', title: '新品发布落地页', kind: 'page', summary: '单页长图，含首屏与三卖点', slides: 1, aspect: '16:9', themeId: 'editorial', tags: ['发布', '落地页'] },
  { id: 'ex-cards', title: '秋日咖啡九宫格', kind: 'card', summary: '3:4 社媒卡片，可直接改字', slides: 9, aspect: '4:5', themeId: 'warm', tags: ['社媒', '卡片'] },
  { id: 'ex-rewrite', title: '品牌介绍改写', kind: 'text', summary: '去 AI 味的语气对照', slides: 1, aspect: '1:1', themeId: 'plain', tags: ['文案', '改写'] },
]

/** 官方示例；只读，不随用户数据变化。 */
export function listExamples(): ExampleEntry[] {
  return EXAMPLES.map(item => ({ ...item }))
}

/**
 * 按 sha 读资产。
 *
 * @returns 文件字节与 content-type。
 */
export async function readAsset(dataDir: string, sha: string): Promise<{ data: Buffer; type: string }> {
  if (!SHA256.test(sha)) throw new DesDesignError('BAD_REQUEST', '资产 id 必须是 64 位 sha256')
  const dir = join(dataDir, 'assets')
  let names: string[] = []
  try {
    names = await readdir(dir)
  } catch {
    throw new DesDesignError('ASSET_MISSING', '资产不存在')
  }
  const name = names.find(item => item.startsWith(`${sha}.`))
  if (!name) throw new DesDesignError('ASSET_MISSING', '资产不存在')
  const ext = name.slice(sha.length + 1).toLowerCase()
  const type = ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : 'application/octet-stream'
  return { data: await readFile(join(dir, name)), type }
}
