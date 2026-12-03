/**
 * PPT 适配器（S1）：把既有 `createEngine()` 包成同一张 `EngineAdapter` 契约。
 *
 * **行为不变**是硬约束：`generate` 仍然调 `buildDeckAsync`，参数与主题别名与原实现完全一致；
 * 新增的 `styles()` 只读引擎暴露的清单，不复制 24/20/20 的数据到本仓库。
 */

import { existsSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { auditPage } from '../../shared/web-page.js'
import { DesDesignError } from '../errors.js'
import type { createEngine } from './engine.js'
import type {
  CheckOutcome,
  EngineAdapter,
  EngineCapabilities,
  EngineProbeView,
  ExportOutcome,
  GenerateInput,
  GenerateOutcome,
  PreviewInput,
  PreviewOutcome,
  StyleCatalog,
} from './contract.js'

type PptEngine = ReturnType<typeof createEngine>

function capabilitiesOf(probeOk: boolean, stylesAvailable: boolean): EngineCapabilities {
  return {
    generate: probeOk,
    preview: probeOk,
    export: probeOk,
    check: false,
    undo: probeOk,
    styles: stylesAvailable,
  }
}

/** 找导出目录里的主 HTML；`build` 的文件名由引擎决定，这里按后缀取最新一份。 */
function findHtml(outputDir: string): string | null {
  try {
    const names = readdirSync(outputDir).filter(name => name.endsWith('.html'))
    if (names.length === 0) return null
    return join(outputDir, names.sort().at(-1) as string)
  } catch {
    return null
  }
}

/**
 * 建 PPT 适配器。
 *
 * @param engine - 既有引擎适配器（唯一 import dsh-ppt 的层）。
 */
export function createPptAdapter(engine: PptEngine): EngineAdapter {
  const probeView = async (): Promise<EngineProbeView> => {
    const raw = await engine.probe()
    const catalog = await engine.styles()
    const capabilities = capabilitiesOf(raw.ok, catalog.available)
    return {
      ok: raw.ok,
      root: raw.root,
      packageVersion: raw.packageVersion,
      capabilities,
      reason: raw.reason,
      styles: catalog,
    }
  }

  const generate = async (input: GenerateInput): Promise<GenerateOutcome> => {
    if (input.deck === undefined) throw new DesDesignError('BAD_REQUEST', 'PPT 生成必须带 deck')
    const built = await engine.build({ outputDir: input.outputDir, deck: input.deck, ...(input.signal === undefined ? {} : { signal: input.signal }) })
    const files = [built.files.pptx, built.files.html].filter(path => path !== '').map(path => path.slice(path.lastIndexOf('\\') + 1))
    return {
      ok: built.ok,
      files,
      primary: built.files.pptx === '' ? null : built.files.pptx,
      degraded: built.ok ? [] : ['生成未通过引擎质检，产物可能不完整'],
    }
  }

  const preview = async (input: PreviewInput): Promise<PreviewOutcome> => {
    const htmlPath = findHtml(input.outputDir)
    if (htmlPath === null) return { available: false, html: null, degraded: ['no-html'], reason: '还没有生成过幻灯片' }
    try {
      return { available: true, html: await readFile(htmlPath, 'utf8'), degraded: [], reason: null }
    } catch (error) {
      return { available: false, html: null, degraded: ['html-unreadable'], reason: error instanceof Error ? error.message : String(error) }
    }
  }

  const exportStation = async (input: PreviewInput): Promise<ExportOutcome> => {
    const pptx = existsSync(join(input.outputDir, 'deck.pptx')) ? join(input.outputDir, 'deck.pptx') : null
    if (pptx === null) return { files: [], degraded: ['pptx-missing'] }
    try {
      await engine.exportDeck({ pptxPath: pptx, outputDir: input.outputDir, format: 'pdf' })
      return { files: ['deck.pdf'], degraded: [] }
    } catch (error) {
      return { files: [], degraded: [`export-failed:${error instanceof Error ? error.message : String(error)}`] }
    }
  }

  const check = async (input: PreviewInput): Promise<CheckOutcome> => {
    const html = await preview(input)
    if (!html.available || html.html === null) {
      return { ok: false, issues: [{ level: 'error', code: 'PPTX_MISSING', message: '还没有可检查的产物' }] }
    }
    const issues = auditPage(html.html)
    return { ok: issues.every(item => item.level !== 'error'), issues }
  }

  return {
    kind: 'ppt',
    capabilities: { generate: true, preview: true, export: true, check: false, undo: true, styles: true },
    probe: probeView,
    generate,
    preview,
    export: exportStation,
    check,
    undo: async input => {
      try {
        await engine.undo({ projectId: input.projectId })
        return { ok: true, degraded: [] }
      } catch (error) {
        return { ok: false, degraded: [error instanceof Error ? error.message : String(error)] }
      }
    },
    styles: async (): Promise<StyleCatalog> => engine.styles(),
  }
}
