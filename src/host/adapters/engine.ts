/**
 * PPT 引擎适配层：唯一允许 import `dsh-ppt` 的地方。
 * 找不到引擎根时返回 `ENGINE_UNAVAILABLE`，工位按"未接通"降级。
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DesDesignError } from '../errors.js'
import type { Deck } from '../../shared/contract.js'
import { emptyStyles, type StyleCatalog, type StyleItem } from './contract.js'

export interface EngineProbe {
  ok: boolean
  capabilities: Record<string, boolean>
  root: string | null
  packageVersion: string | null
  reason: string | null
}

export interface BuildFileSet {
  html: string
  pptx: string
  json: string
}

export interface BuildResult {
  ok: boolean
  deckId: string
  revision: number
  slideCount: number
  files: BuildFileSet
  quality: { ok: boolean; errorCount: number; warningCount: number } | null
}

interface EngineModule {
  buildDeckAsync(options: Record<string, unknown>): Promise<Record<string, unknown>>
  readDeckProject(options: Record<string, unknown>): Record<string, unknown>
  editDeck(options: Record<string, unknown>): Promise<Record<string, unknown>>
  undoDeck(options: Record<string, unknown>): Promise<Record<string, unknown>>
  renderDeck(options: Record<string, unknown>): Promise<unknown>
  checkDeck(options: Record<string, unknown>): Record<string, unknown>
  /** 样式目录：引擎暴露才读，读不到就报不可用（不复制数据到本仓库）。 */
  listThemes?(lang?: string): unknown[]
  listMasterPresets?(lang?: string): unknown[]
  listTemplates?(lang?: string): unknown[]
  /** 旧稿导入（pptx → deck 工程）。 */
  importPptxDeck?(options: Record<string, unknown>): Promise<Record<string, unknown>>
  /** 文档剖析（xlsx / csv / tsv / docx / pdf → 页面草稿）；只解析，不建工程。 */
  extractOfficeSource?(options: Record<string, unknown>): Promise<Record<string, unknown>>
}

const ENGINE_FUNCTIONS = ['buildDeckAsync', 'readDeckProject', 'editDeck', 'undoDeck', 'renderDeck', 'checkDeck'] as const

/** 工作台内部主题 id → dsh-ppt 主题 id；`default` 是产品默认，落到最中性的 swiss。 */
const THEME_ALIASES: Record<string, string> = { default: 'swiss' }

/** 工作台内部版式名 → dsh-ppt 版式名；未列出的原样交给引擎，让它明确报错。 */
const LAYOUT_ALIASES: Record<string, string> = {
 content: 'bullets',
 compare: 'comparison',
 split: 'cards',
 body: 'bullets',
 hero: 'cover',
}

export interface EngineOptions {
  /** 显式引擎根，优先于探测。 */
  enginePath?: string
  /** 测试注入的模块；生产不传。 */
  moduleOverride?: EngineModule
  /** 测试注入的候选根。 */
  roots?: string[]
}

function defaultRoots(explicit?: string): string[] {
  const roots: string[] = []
  if (explicit !== undefined && explicit.trim() !== '') roots.push(resolve(explicit))
  const vendor = join(process.cwd(), 'vendor', 'dsh-ppt-engine')
  roots.push(vendor)
  roots.push(join(homedir(), '.dsh', 'profiles', 'desktop', 'node_modules', 'dsh-ppt'))
  roots.push(join(process.cwd(), 'node_modules', 'dsh-ppt'))
  return roots
}

function readPackage(root: string): { name?: string; version?: string } | null {
  try {
    return JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { name?: string; version?: string }
  } catch {
    return null
  }
}

/** 找引擎根：必须存在 `package.json` 且 `name === dsh-ppt`。 */
export function findEngineRoot(roots: string[]): string | null {
  for (const root of roots) {
    if (!existsSync(join(root, 'skills', 'dsh-ppt', 'scripts', 'deck-advanced.mjs'))) continue
    if (readPackage(root)?.name === 'dsh-ppt') return root
  }
  return null
}

function capsOf(module: EngineModule): Record<string, boolean> {
  return Object.fromEntries(ENGINE_FUNCTIONS.map(name => [name, typeof (module as unknown as Record<string, unknown>)[name] === 'function']))
}

async function importEngine(root: string): Promise<EngineModule> {
  const entry = pathToFileURL(join(root, 'skills', 'dsh-ppt', 'scripts', 'deck-advanced.mjs')).href
  return (await import(entry)) as EngineModule
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

function fileSetOf(value: unknown): BuildFileSet {
  const files = asRecord(value)
  return { html: String(files.html ?? ''), pptx: String(files.pptx ?? ''), json: String(files.json ?? '') }
}

/**
 * 引擎适配器。
 *
 * @param options - 显式根或测试注入模块。
 */
export function createEngine(options: EngineOptions = {}) {
  let module: EngineModule | null = options.moduleOverride ?? null
  let root: string | null = options.moduleOverride === undefined ? null : '(injected)'
  let version: string | null = null
  let reason: string | null = null

  const probe = async (): Promise<EngineProbe> => {
    if (module === null) {
      const found = findEngineRoot(options.roots ?? defaultRoots(options.enginePath))
      if (found === null) {
        reason = '没有找到 dsh-ppt 引擎根'
        return { ok: false, root: null, packageVersion: null, capabilities: {}, reason }
      }
      root = found
      version = readPackage(found)?.version ?? null
      try {
        module = await importEngine(found)
      } catch (error) {
        reason = error instanceof Error ? error.message : String(error)
        module = null
        return { ok: false, root: found, packageVersion: version, capabilities: {}, reason }
      }
    }
    return { ok: true, root, packageVersion: version, capabilities: capsOf(module), reason: null }
  }

  const requireModule = async (): Promise<EngineModule> => {
    const status = await probe()
    if (status.ok && module !== null) return module
    throw new DesDesignError('ENGINE_UNAVAILABLE', status.reason ?? 'PPT 引擎未接通')
  }

  const build = async (input: { outputDir: string; deck: Deck; signal?: AbortSignal }): Promise<BuildResult> => {
    const engine = await requireModule()
    const raw = await engine.buildDeckAsync({
      outputDir: input.outputDir,
      cwd: input.outputDir,
      title: input.deck.title,
      language: input.deck.language,
      theme: THEME_ALIASES[input.deck.theme] ?? input.deck.theme,
      aspect: input.deck.aspect,
      slides: input.deck.slides.map(slide => ({
       ...slide,
       layout: LAYOUT_ALIASES[slide.layout] ?? slide.layout,
      })),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    })
    const quality = asRecord(raw.quality)
    return {
      ok: raw.ok === true,
      deckId: String(raw.deckId ?? ''),
      revision: Number(raw.revision ?? 1),
      slideCount: Number(raw.slideCount ?? input.deck.slides.length),
      files: fileSetOf(raw.files),
      quality: raw.quality === undefined ? null : {
        ok: quality.ok === true,
        errorCount: Number(quality.errorCount ?? 0),
        warningCount: Number(quality.warningCount ?? 0),
      },
    }
  }

  const exportDeck = async (input: { pptxPath: string; outputDir: string; format: string }): Promise<unknown> => {
    const engine = await requireModule()
    return engine.renderDeck({ pptxPath: input.pptxPath, outputDir: input.outputDir, format: input.format, timeoutMs: 120_000 })
  }

  /**
   * 运行时读引擎的样式能力：24 主题 / 20 蓝图 / 20 范本由引擎给，本仓库不存副本。
   *
   * 缺函数（老版本引擎）时 `available=false`，由界面降级并提示升级，不假装空列表。
   */
  const styles = async (): Promise<StyleCatalog> => {
    const status = await probe()
    if (!status.ok || module === null) return emptyStyles(status.reason ?? 'PPT 引擎未接通')
    const pick = (value: unknown): StyleItem[] =>
      Array.isArray(value)
        ? value
            .map((item, index): StyleItem => {
              const row = asRecord(item)
              const id = typeof row.id === 'string' && row.id !== '' ? row.id : `auto-${index}`
              const name = typeof row.name === 'string' && row.name !== '' ? row.name : id
              const note = typeof row.mood === 'string' ? row.mood : typeof row.sourceStyle === 'string' ? row.sourceStyle : undefined
              return { id, name, ...(note === undefined ? {} : { note }) }
            })
            .slice(0, 64)
        : []
    const themes = module.listThemes === undefined ? [] : pick(module.listThemes('zh'))
    const blueprints = module.listMasterPresets === undefined ? [] : pick(module.listMasterPresets('zh'))
    const templates = module.listTemplates === undefined ? [] : pick(module.listTemplates('zh'))
    const available = themes.length > 0 || blueprints.length > 0 || templates.length > 0
    return {
      available,
      themes,
      blueprints,
      templates,
      reason: available ? null : '引擎没有暴露样式清单（需要 dsh-ppt ≥ 1.1）',
    }
  }

  /** 旧稿打开：pptx 导入成工作台稿件；引擎缺函数时明确报不可用。 */
  const importDeck = async (input: { pptxPath: string; outputDir: string }): Promise<Record<string, unknown>> => {
    const engine = await requireModule()
    if (engine.importPptxDeck === undefined) throw new DesDesignError('ENGINE_UNAVAILABLE', '引擎不支持旧稿导入')
    return engine.importPptxDeck({ pptxPath: input.pptxPath, outputDir: input.outputDir, cwd: input.outputDir })
  }

  /**
   * 文档剖析：只取页面草稿，不写工程。
   *
   * 为什么不直接调引擎的 `importOfficeDeck`：那会写成 dsh-ppt 自己的工程格式，
   * 与本仓库的 `Deck` 契约不一致；这里只要 `slides`，由 `normalizeDeckPlan` 归一，
   * 建工程仍走我们自己的仓储与版本链。
   */
  const absorbOffice = async (input: { filePath: string; cwd: string; lang?: string }): Promise<Record<string, unknown>> => {
    const engine = await requireModule()
    if (engine.extractOfficeSource === undefined) throw new DesDesignError('ENGINE_UNAVAILABLE', '引擎不支持文档剖析（需要 dsh-ppt ≥ 1.1）')
    return engine.extractOfficeSource({ filePath: input.filePath, cwd: input.cwd, lang: input.lang ?? 'zh' })
  }

  return { probe, build, exportDeck, styles, importDeck, absorbOffice, read: async (deckPath: string) => (await requireModule()).readDeckProject({ deckPath }), edit: async (input: Record<string, unknown>) => (await requireModule()).editDeck(input), undo: async (input: Record<string, unknown>) => (await requireModule()).undoDeck(input) }
}

export type EngineAdapter = ReturnType<typeof createEngine>
