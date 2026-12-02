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

  return { probe, build, exportDeck, read: async (deckPath: string) => (await requireModule()).readDeckProject({ deckPath }), edit: async (input: Record<string, unknown>) => (await requireModule()).editDeck(input), undo: async (input: Record<string, unknown>) => (await requireModule()).undoDeck(input) }
}

export type EngineAdapter = ReturnType<typeof createEngine>
