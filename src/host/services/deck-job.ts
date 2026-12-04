/**
 * 建稿作业（P27-1）：计划 → 引擎产物 → 可直接展示的帧。
 *
 * 只依赖 `EngineAdapter` 的 `build`，不碰路由、不碰存储真源；作业目录由调用方给根，
 * 一稿一目录（`<root>/<deckId>`），这样"同一 deckId 只写一次"在文件系统层面就成立。
 *
 * 与 `dsh-ppt` 的分工：这里只做"计划校验 + 目录编排 + 帧注入"，
 * 真正的排版/渲染/质量检查全在引擎里，本仓库不产出第二份 HTML。
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Deck } from '../../shared/contract.js'
import { normalizeDeckPlan, type PlanIssue } from '../../shared/ppt-plan.js'
import { injectFrameBridge } from '../../shared/ppt-frame.js'
import { DesDesignError } from '../errors.js'
import type { EngineAdapter } from '../adapters/engine.js'

export interface DeckJobInput {
  /** 模型给的松 JSON 计划。 */
  plan: unknown
  /** 作业根目录（工作区级），一稿一子目录。 */
  root: string
  /** 指定稿 id 便于重放；不给就新建。 */
  deckId?: string
  /** 语言/主题缺省值，覆盖计划里的空值。 */
  language?: string
  theme?: string
  signal?: AbortSignal
}

export interface DeckJobResult {
  deckId: string
  revision: number
  slideCount: number
  /** 归一阶段的问题：坏页丢弃、槽位降级。界面按 `warnings` 展示，不当作失败。 */
  issues: PlanIssue[]
  quality: { ok: boolean; errorCount: number; warningCount: number } | null
  /** 产物绝对路径；`html` 就是工作台要展示的那一份。 */
  files: { html: string; pptx: string; json: string }
  /** 已注入桥的 HTML 全文，调用方直接写盘或走路由返回。 */
  frameHtml: string
  /** 计划归一后的稿件，写入 `deck.json` 前最后可以核对一次。 */
  deck: Deck
}

/** 只做 id 白名单，防止调用方把路径塞进目录名。 */
function safeId(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim()
  return /^[A-Za-z0-9_-]{1,64}$/.test(trimmed) ? trimmed : `deck-${randomUUID().replace(/-/g, '').slice(0, 12)}`
}

/**
 * 建稿。
 *
 * @param engine - 引擎适配器（生产由 host 注入，测试用假实现）。
 * @returns 产物路径、帧 HTML 与提醒；计划连一页都没有时抛 `BAD_REQUEST`。
 */
export async function runDeckJob(engine: EngineAdapter, input: DeckJobInput): Promise<DeckJobResult> {
  const normalized = normalizeDeckPlan(input.plan, {
    ...(input.language === undefined ? {} : { language: input.language }),
    ...(input.theme === undefined ? {} : { theme: input.theme }),
  })
  if (normalized.deck.slides.length === 0) {
    throw new DesDesignError('BAD_REQUEST', normalized.issues[0]?.message ?? '计划里没有可用的页')
  }
  const deckId = safeId(input.deckId)
  const outputDir = join(input.root, deckId)
  await mkdir(outputDir, { recursive: true })
  const built = await engine.build({
    outputDir,
    deck: normalized.deck,
    ...(input.signal === undefined ? {} : { signal: input.signal }),
  })
  if (built.ok !== true) throw new DesDesignError('RENDER_FAILED', '引擎没有产出可用稿件')
  const html = await readFrame(built.files.html)
  return {
    deckId,
    revision: built.revision,
    slideCount: built.slideCount,
    issues: normalized.issues,
    quality: built.quality,
    files: built.files,
    frameHtml: injectFrameBridge(html, { deckId }),
    deck: normalized.deck,
  }
}

/** 读帧；读不到就是文件不存在，按 `PROJECT_NOT_FOUND` 报，而不是回半截 HTML。 */
async function readFrame(path: string): Promise<string> {
  if (path === '') throw new DesDesignError('PROJECT_NOT_FOUND', '引擎没有给出 HTML 产物')
  try {
    return await readFile(path, 'utf8')
  } catch {
    throw new DesDesignError('PROJECT_NOT_FOUND', `读不到画面文件：${path}`)
  }
}
