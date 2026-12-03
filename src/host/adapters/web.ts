/**
 * 网页引擎适配器（S1）：两层复用本机 skill，缺依赖就明确降级。
 *
 * 知识层（编排与审美，作为 Agent 的 skill 上下文）：
 *   `web-design`（编排）→ `design-core`（反 AI 味 / DESIGN.md）
 *   → `design-taste-frontend` / `impeccable`（审美与打磨）。
 * 渲染层（真出产物）：
 *   `guizang-page-skill` 的 `assets/*.css` 与 `scripts/export.mjs`（HTML / 长图 / PDF）。
 *
 * 降级链：skill 齐 + Playwright 在 → 真渲染长图/PDF；缺任一项 → 只出 HTML，
 * 并在 `degraded` 里写清缺什么。**不伪造成功**：`primary` 指向真实写出的文件。
 */

import { spawn } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { buildPageHtml, auditPage, PAGE_STYLES, resolvePageStyle } from '../../shared/web-page.js'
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

/** 一层 skill 的说明书：设置页"设计"分栏按这张表渲染中文说明。 */
export interface WebSkillRow {
  name: string
  layer: 'knowledge' | 'render'
  label: string
  purpose: string
  /** 运行时探测结果；false 时界面标灰并给出替代路径。 */
  detected: boolean
}

/** 知识层与渲染层的固定清单（顺序即编排顺序）。 */
const WEB_SKILLS: ReadonlyArray<Omit<WebSkillRow, 'detected'>> = [
  { name: 'web-design', layer: 'knowledge', label: '网页编排', purpose: '把 brief 拆成信息结构、页面节奏与交付清单。' },
  { name: 'design-core', layer: 'knowledge', label: '反 AI 味', purpose: '禁用彩虹渐变/玻璃拟态，先立排版层级，产出 DESIGN.md 口径。' },
  { name: 'design-taste-frontend', layer: 'knowledge', label: '前端审美', purpose: '给出间距、字号、密度的判断基线；缺失时退回 design-core。' },
  { name: 'impeccable', layer: 'knowledge', label: '细节打磨', purpose: '交付前的对齐、行高、边界与空状态复核。' },
  { name: 'guizang-page-skill', layer: 'render', label: '真渲染', purpose: 'assets/*.css 提供版式，scripts/export.mjs 出 HTML/长图/PDF。' },
]

export interface WebEngineOptions {
  /** skill 根目录候选；测试可注入。 */
  skillRoots?: string[]
  /** Playwright 探测根；测试可注入。 */
  playwrightRoots?: string[]
  /** 测试注入：跳过子进程，直接记录调用。 */
  runExport?: (input: { script: string; htmlPath: string; outputDir: string }) => Promise<{ ok: boolean; message: string }>
}

function defaultSkillRoots(): string[] {
  return [join(homedir(), '.dsh', 'skills'), join(homedir(), '.agents', 'skills'), join(homedir(), 'Doubao', 'skills')]
}

function defaultPlaywrightRoots(): string[] {
  return [join(process.cwd(), 'node_modules', 'playwright'), join(homedir(), '.dsh', 'profiles', 'desktop', 'node_modules', 'playwright')]
}

function findSkillRoot(name: string, roots: readonly string[]): string | null {
  for (const root of roots) {
    const candidate = join(root, name)
    if (existsSync(join(candidate, 'SKILL.md'))) return candidate
  }
  return null
}

/** 读完两层 skill 的探测结果；设置页与 probe 共用。 */
export function inspectWebSkills(options: WebEngineOptions = {}): WebSkillRow[] {
  const roots = options.skillRoots ?? defaultSkillRoots()
  return WEB_SKILLS.map(row => ({ ...row, detected: findSkillRoot(row.name, roots) !== null }))
}

function hasPlaywright(roots: readonly string[]): boolean {
  return roots.some(root => existsSync(join(root, 'package.json')) || existsSync(root))
}

function capabilitiesOf(playwright: boolean, renderSkill: boolean): EngineCapabilities {
  return {
    generate: true,
    preview: true,
    // 真导出（长图/PDF）只在渲染 skill 与 Playwright 同时在时成立；否则仍能落 HTML。
    export: renderSkill && playwright,
    check: true,
    undo: false,
    styles: true,
  }
}

/** 渲染层 CSS：找到 `guizang-page-skill/assets/*.css` 就并进页面，否则用内置令牌。 */
function readRenderCss(renderRoot: string | null): string {
  if (renderRoot === null) return ''
  const assets = join(renderRoot, 'assets')
  try {
    return readdirSync(assets)
      .filter(name => name.endsWith('.css'))
      .slice(0, 3)
      .map(name => {
        try {
          return readFileSync(join(assets, name), 'utf8')
        } catch {
          return ''
        }
      })
      .join('\n')
  } catch {
    return ''
  }
}

/** 子进程最小环境：只带 PATH 与系统必需项，不继承用户全局变量。 */
function minimalEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const key of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  return env
}

function killTree(child: ReturnType<typeof spawn>): void {
  if (child.pid === undefined) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    return
  }
  child.kill('SIGKILL')
}

async function runExportScript(script: string, htmlPath: string, outputDir: string): Promise<{ ok: boolean; message: string }> {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [script, '--html', htmlPath, '--out', outputDir, '--format', 'png,pdf'], {
      cwd: outputDir,
      env: minimalEnv(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    const timer = setTimeout(() => {
      killTree(child)
      resolve({ ok: false, message: '导出脚本超时（90s）' })
    }, 90_000)
    child.stderr?.on('data', chunk => {
      stderr += String(chunk)
    })
    child.on('error', error => {
      clearTimeout(timer)
      resolve({ ok: false, message: error.message })
    })
    child.on('close', code => {
      clearTimeout(timer)
      resolve(code === 0 ? { ok: true, message: '' } : { ok: false, message: stderr.slice(0, 400) || `退出码 ${String(code)}` })
    })
  })
}

/**
 * 建网页适配器。
 *
 * @param options - skill 根、Playwright 根与测试注入的导出函数。
 */
export function createWebEngine(options: WebEngineOptions = {}): EngineAdapter {
  const skillRoots = options.skillRoots ?? defaultSkillRoots()
  const playwrightRoots = options.playwrightRoots ?? defaultPlaywrightRoots()
  let cache: EngineProbeView | null = null

  const detect = (): { ok: boolean; skills: WebSkillRow[]; renderRoot: string | null; playwright: boolean; reason: string | null } => {
    const skills = inspectWebSkills({ ...options, skillRoots })
    const renderRoot = findSkillRoot('guizang-page-skill', skillRoots)
    const playwright = hasPlaywright(playwrightRoots)
    const missing: string[] = []
    if (skills.find(row => row.name === 'web-design')?.detected !== true) missing.push('web-design')
    if (skills.find(row => row.name === 'design-core')?.detected !== true) missing.push('design-core')
    if (renderRoot === null) missing.push('guizang-page-skill')
    if (!playwright) missing.push('playwright')
    const reason = missing.length === 0 ? null : `缺 ${missing.join(' / ')}：只出 HTML，长图与 PDF 降级`
    return { ok: true, skills, renderRoot, playwright, reason }
  }

  const probe = async (): Promise<EngineProbeView> => {
    const found = detect()
    const capabilities = capabilitiesOf(found.playwright, found.renderRoot !== null)
    cache = {
      ok: found.ok,
      root: found.renderRoot,
      packageVersion: null,
      capabilities,
      reason: found.reason,
      styles: { available: true, themes: PAGE_STYLES.map(style => ({ id: style.id, name: style.label })), blueprints: [], templates: [], reason: found.reason },
    }
    return cache
  }

  const styles = async (): Promise<StyleCatalog> => (await probe()).styles

  const generate = async (input: GenerateInput): Promise<GenerateOutcome> => {
    const found = detect()
    const styleId = input.brief.styleId ?? 'editorial'
    const html = buildPageHtml({
      title: input.brief.title,
      kicker: input.brief.goal,
      lede: input.brief.audience === undefined ? undefined : `面向 ${input.brief.audience}：${input.brief.goal ?? input.brief.title}`,
      sections: input.brief.sections ?? ['目标与背景', '方案要点', '下一步'],
      styleId,
      cta: '开始使用',
    })
    const renderCss = readRenderCss(found.renderRoot)
    const finalHtml = renderCss === '' ? html : html.replace('</style>', `${renderCss}\n</style>`)
    const htmlPath = join(input.outputDir, 'page.html')
    await mkdir(input.outputDir, { recursive: true })
    await writeFile(htmlPath, finalHtml, 'utf8')
    const degraded: string[] = []
    if (found.renderRoot === null) degraded.push('render-skill-missing')
    if (!found.playwright) degraded.push('playwright-missing')
    return { ok: true, files: ['page.html'], primary: htmlPath, degraded }
  }

  const preview = async (input: PreviewInput): Promise<PreviewOutcome> => {
    const htmlPath = join(input.outputDir, 'page.html')
    try {
      return { available: true, html: await readFile(htmlPath, 'utf8'), degraded: [], reason: null }
    } catch {
      return { available: false, html: null, degraded: ['no-generated-page'], reason: '还没有生成过页面' }
    }
  }

  const exportStation = async (input: PreviewInput): Promise<ExportOutcome> => {
    const found = detect()
    const htmlPath = join(input.outputDir, 'page.html')
    const degraded: string[] = []
    if (!existsSync(htmlPath)) return { files: [], degraded: ['page-missing'] }
    const exportScript = found.renderRoot === null ? null : join(found.renderRoot, 'scripts', 'export.mjs')
    if (exportScript === null || !existsSync(exportScript)) degraded.push('render-skill-missing')
    else if (!found.playwright) degraded.push('playwright-missing')
    else {
      const runner = options.runExport ?? ((input: { script: string; htmlPath: string; outputDir: string }) => runExportScript(input.script, input.htmlPath, input.outputDir))
      const result = await runner({ script: exportScript, htmlPath, outputDir: input.outputDir })
      if (!result.ok) degraded.push(`export-script-failed:${result.message}`)
    }
    if (degraded.length > 0) degraded.push('长图/PDF 未生成，HTML 可用')
    return { files: ['page.html'], degraded }
  }

  const check = async (input: PreviewInput): Promise<CheckOutcome> => {
    const htmlPath = join(input.outputDir, 'page.html')
    let html = ''
    try {
      html = await readFile(htmlPath, 'utf8')
    } catch {
      return { ok: false, issues: [{ level: 'error', code: 'PAGE_MISSING', message: '还没有生成页面' }] }
    }
    const issues = auditPage(html)
    return { ok: issues.every(item => item.level !== 'error'), issues }
  }

  return {
    kind: 'page',
    get capabilities() {
      return capabilitiesOf(hasPlaywright(playwrightRoots), findSkillRoot('guizang-page-skill', skillRoots) !== null)
    },
    probe,
    generate,
    preview,
    export: exportStation,
    check,
    undo: async () => ({ ok: false, degraded: ['网页工位无逐步撤销，请用版本回滚'] }),
    styles,
  }
}

/** 供设置页展示的一套 token（按当前风格）。 */
export function pageStyleTokens(styleId: string): Record<string, string> {
  return { ...resolvePageStyle(styleId).tokens, measure: String(resolvePageStyle(styleId).measure) }
}

export { WEB_SKILLS }
