/**
 * 引擎适配契约（S1）：`probe / generate / preview / export / check / undo` 六件事。
 *
 * 之前的 `adapters/engine.ts` 是 PPT 专用（`build/exportDeck/...`）；这里把
 * "一类产物怎么生成"抽成同一张契约，PPT 与网页各自实现，行为互不影响。
 *
 * 约定：每个实现都必须声明 `capabilities`，缺能力就报 false，由 UI 降级；
 * 不允许"方法存在但内部抛未实现"。
 */

import type { Deck } from '../../shared/contract.js'

/** 产物家族；与 `ProjectKind` 的 `ppt / page` 对齐。 */
export type EngineKind = 'ppt' | 'page'

/** 风格条目：主题 / 蓝图 / 范本共用一张形状。 */
export interface StyleItem {
  id: string
  name: string
  note?: string
}

/** 运行时读到的样式目录；`available=false` 时 UI 显示降级而不是空列表。 */
export interface StyleCatalog {
  available: boolean
  themes: StyleItem[]
  blueprints: StyleItem[]
  templates: StyleItem[]
  reason: string | null
}

/** 能力表；键固定，值只表示"这个实现真的能跑"。 */
export interface EngineCapabilities {
  generate: boolean
  preview: boolean
  export: boolean
  check: boolean
  undo: boolean
  styles: boolean
}

export interface EngineProbeView {
  ok: boolean
  root: string | null
  packageVersion: string | null
  capabilities: EngineCapabilities
  reason: string | null
  styles: StyleCatalog
}

/** brief：一份可复用的创建说明；字段按产物家族取值。 */
export interface ProjectBrief {
  title: string
  goal?: string
  audience?: string
  /** 网页风格 id / PPT 主题 id。 */
  styleId?: string
  aspect?: string
  /** 网页分节标题；PPT 由 `deck` 提供。 */
  sections?: string[]
  /** 字数上限（文字工位用，网页可忽略）。 */
  words?: number
}

export interface GenerateInput {
  projectId: string
  outputDir: string
  brief: ProjectBrief
  /** PPT 专用：已解析的稿件。 */
  deck?: Deck
  signal?: AbortSignal
}

export interface GenerateOutcome {
  ok: boolean
  /** 相对 `outputDir` 的文件名。 */
  files: string[]
  /** 主产物绝对路径（HTML 或 PPTX）。 */
  primary: string | null
  /** 明确降级项：缺依赖时写清缺什么，不伪造成功。 */
  degraded: string[]
}

export interface PreviewInput {
  projectId: string
  outputDir: string
}

export interface PreviewOutcome {
  available: boolean
  html: string | null
  degraded: string[]
  reason: string | null
}

export interface ExportOutcome {
  files: string[]
  degraded: string[]
}

/** 检查项使用中性形状，PPT 与网页各自填 code。 */
export interface EngineIssue {
  level: 'error' | 'warn'
  code: string
  message: string
}

export interface CheckOutcome {
  ok: boolean
  issues: EngineIssue[]
}

export interface EngineAdapter {
  readonly kind: EngineKind
  readonly capabilities: EngineCapabilities
  probe(): Promise<EngineProbeView>
  generate(input: GenerateInput): Promise<GenerateOutcome>
  preview(input: PreviewInput): Promise<PreviewOutcome>
  export(input: PreviewInput): Promise<ExportOutcome>
  check(input: PreviewInput & { signal?: AbortSignal }): Promise<CheckOutcome>
  undo(input: { projectId: string }): Promise<{ ok: boolean; degraded: string[] }>
  styles(): Promise<StyleCatalog>
}

/** 空能力表：未接通的实现用它，避免到处写六行 false。 */
export const NO_CAPABILITIES: EngineCapabilities = {
  generate: false,
  preview: false,
  export: false,
  check: false,
  undo: false,
  styles: false,
}

/** 空目录：`available=false` 且给出原因。 */
export function emptyStyles(reason: string): StyleCatalog {
  return { available: false, themes: [], blueprints: [], templates: [], reason }
}
