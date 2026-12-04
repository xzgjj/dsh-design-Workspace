/**
 * 对外契约（Contract）。
 *
 * 只放跨层共享的类型与常量：Host 路由、Client、CLI、测试都从这里取，
 * 避免同一件事写两遍。没有 Node / React / I/O 依赖。
 *
 * 冻结规则（`AGENTS.md` §4）：后续阶段只增字段、不改既有字段语义；
 * 不兼容变更必须递增 `CONTRACT_VERSION` 并同步 `docs/API-DATA.md`。
 */

/** 页面与 Host 之间的接口版本；任何不兼容变更都必须递增。 */
export const CONTRACT_VERSION = 1 as const

/** 引擎适配层版本（P0/P1 尚未接引擎，固定 0）。 */
export const ADAPTER_VERSION = 0 as const

/**
 * 工程 id 形状：`des-` + 6..32 位小写字母数字。
 *
 * 全项目只此一份：目录、画布、批注、页面直出都拿它做白名单，
 * 分散成多份正则迟早会有一处被放宽。
 */
export const PROJECT_ID_PATTERN = /^des-[a-z0-9]{6,32}$/

/** 路由前缀，Client 与 CLI 只认这一处；路径拼装见 `api-paths.ts`。 */
export const API_PREFIX = '/des-design/api' as const

/**
 * 错误码全集（P0 冻结；后续只增不改）。
 *
 * HTTP 映射见 `src/host/errors.ts` 的 `ERROR_STATUS`，两边必须逐条对齐。
 */
export const ERROR_CODES = [
  'FORBIDDEN',
  'NOT_FOUND',
  'METHOD_NOT_ALLOWED',
  'INTERNAL',
  'BAD_REQUEST',
  'PAYLOAD_TOO_LARGE',
  'REVISION_CONFLICT',
  'OP_UNSUPPORTED',
  'PROJECT_NOT_FOUND',
  'ENGINE_UNAVAILABLE',
  'ENGINE_VERSION',
  'RENDER_FAILED',
  'EXPORT_FAILED',
  'NO_MODEL',
  'NO_VISION_MODEL',
  'AGENT_UNAVAILABLE',
  'TURN_BUSY',
  'CANCELED',
  'PROVIDER_ERROR',
  'SKILL_MISSING',
  'JOB_INTERRUPTED',
  'DISK_FULL',
  'ASSET_MISSING',
  'BRIDGE_DISABLED',
  'BRIDGE_DENIED',
  'BRIDGE_TIMEOUT',
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

/** 统一响应信封：成功一定有 data，失败一定有 error。 */
export type Envelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: ErrorCode; message: string; details?: unknown } }

export interface ModelSelection {
  provider: string
  model: string
}

/** 引擎探测结果；P0/P1 恒为未接入，P3 由适配层填充。 */
export interface EngineStatus {
  ok: boolean
  root: string | null
  packageVersion: string | null
  capabilities: Record<string, boolean>
}

export interface SkillsStatus {
  ppt: boolean
  page: boolean
  card: boolean
  humanizer: boolean
  voice: boolean
}

export interface QueueStatus {
  running: number
  queued: number
}

export interface DiskStatus {
  freeBytes: number | null
}

/** `GET /status` 的返回体；字段名在 P0 冻结。 */
export interface StatusView {
  app: 'des-design'
  packageVersion: string
  contractVersion: number
  adapterVersion: number
  engine: EngineStatus
  agent: { available: boolean }
  model: { current: ModelSelection | null }
  skills: SkillsStatus
  queue: QueueStatus
  disk: DiskStatus
  /** 只列真正接通的能力；没接不许先报。 */
  capabilities: string[]
  /** 运行态快照；测试桩可省略。 */
  runtime?: RuntimeStatus
}

export type ProjectKind = 'ppt' | 'page' | 'card' | 'text'
/** 工位专属工作区：每个工位一个真实目录，首次访问时创建。 */
export interface StationWorkspaceView {
  kind: ProjectKind
  path: string
}
export type Aspect = '16:9' | '4:5' | '1:1'
export type ProjectSource = 'blank' | 'template' | 'example' | 'clone' | 'import'
export type Actor = 'user' | 'chat' | 'system'

/** 工程元信息；`revision` 只由仓储递增。 */
export interface ProjectMeta {
  id: string
  kind: ProjectKind
  title: string
  aspect: Aspect
  themeId: string
  masterId: string
  brandLocked: boolean
  createdAt: number
  updatedAt: number
  revision: number
  slideCount: number
  thumbnail?: string
  source: ProjectSource
  originId?: string
}

export interface SlideItem {
  tag?: string
  title?: string
  value?: string
  unit?: string
  detail?: string
  [key: string]: unknown
}

export interface ChartSpec {
  type?: string
  [key: string]: unknown
}

/** 单页；字段与 `dsh-ppt` 引擎 manifest 对齐，允许保留引擎专有字段。 */
export interface Slide {
  id: string
  layout: string
  variant?: string
  title: string
  kicker?: string
  takeaway?: string
  source?: string
  notes?: string
  items?: SlideItem[]
  chart?: ChartSpec
  chrome?: string
  cardMaterial?: string
  iconMode?: string
  reveal?: 'step' | 'all'
  themeId?: string
  masterId?: string
  [key: string]: unknown
}

/** 稿件（引擎原生 manifest 的子集 + 透传字段）。 */
export interface Deck {
  title: string
  language: string
  theme: string
  slides: Slide[]
  revision?: number
  aspect?: Aspect
  data?: Record<string, number>
  [key: string]: unknown
}

export interface Project {
  meta: ProjectMeta
  deck: Deck
  assets: string[]
  warnings: string[]
  payload?: StationPayload
  /** 工程目录绝对路径；仅详情接口返回，供工位把对话绑定到项目工作区。 */
  workspace?: string
}

/** 网页工位载荷：结构、风格、页面 HTML 与素材。 */
export interface WebProject {
 kind: 'landing' | 'doc' | 'portfolio' | 'campaign'
 brief: { title: string; audience?: string; goal?: string }
 outline: Array<{ pageId: string; title: string; path: string; sections: string[] }>
 style: { directionId: string; tokens: Record<string, string>; components: Record<string, string> }
 pages: Array<{ id: string; html: string; status: 'empty' | 'draft' | 'ready' | 'error'; revision: number }>
 assets: Array<{ id: string; kind: 'image' | 'icon' | 'font'; path: string; alt?: string; usedBy: string[] }>
}

/** 卡片画幅 / 主题 / 版式：与 `card-plan.ts` 的预设一一对应，新增只加预设。 */
export type CardAspect = '3:4' | '4:5' | '1:1' | '21:9' | '9:16'
export type CardTheme = 'ink-classic' | 'indigo-porcelain' | 'forest-ink' | 'kraft-paper' | 'dune' | 'midnight-ink' | 'ikb' | 'lemon' | 'lemon-green' | 'safety-orange'
export type CardLayout = 'cover' | 'point' | 'comparison' | 'checklist' | 'quote' | 'end'

/** 卡片组载荷：组内画幅、主题一致；`layout` 缺省按观点渲染（兼容旧载荷）。 */
export interface CardSet {
 aspect: CardAspect
 groupId: string
 theme?: CardTheme
 cards: Array<{ id: string; title: string; body: string; image?: string; status: 'draft' | 'ready' | 'failed'; render?: string; layout?: CardLayout; footnote?: string }>
}

/** 文字工位载荷：原文 + 改写 + 逐段取舍。 */
export interface TextDoc {
 source: string
 rewritten: string
 segments: Array<{ id: string; kind: 'keep' | 'replace' | 'delete' | 'add'; before: string; after: string }>
}

export type StationPayload =
 | { kind: 'page'; web: WebProject }
 | { kind: 'card'; cards: CardSet }
 | { kind: 'text'; text: TextDoc }

/** 应用外壳向工位页传入的工程快照（客户端不直接读仓储）。 */
export type WorkbenchProject = Pick<Project, 'meta' | 'deck'>

/** PPT 工位候选：只存临时引用，采用后才进工程事务。 */
export interface FrameCandidate {
 id: string
 slideId: string
 layout: string
 variant: string
 density: 'airy' | 'balanced' | 'compact'
 expiresAt: number
}

/** 导出产物（本机绝对路径，供用户直接打开目录）。 */
export interface ExportArtifact {
 name: string
 path: string
 bytes: number
}

export interface ExportView {
 revision: number
 files: ExportArtifact[]
 quality: { ok: boolean; errorCount: number; warningCount: number } | null
}

/** 引擎探测：`ok=false` 时工位只降级，不报错页。 */
export interface EngineStatusView {
 ok: boolean
 root: string | null
 packageVersion: string | null
 capabilities: Record<string, boolean>
 reason: string | null
}

/** 运行态计数：只放计数与时间戳，不放正文。 */
export interface RuntimeStatus {
 queue: { running: number; queued: number }
 jobs: { succeeded: number; failed: number; interrupted: number }
 errors: Record<string, number>
 recovery: { lastAt: number | null; recovered: number }
 gc: { lastRunAt: number | null; freedBytes: number }
}

/** 作品库条目：只存路径引用，不复制文件。 */
export interface Work {
  id: string
  root: string
  entry: string
  files: string[]
  kind: 'html' | 'image' | 'pdf' | 'file'
  skill: string
  title: string
  theme?: string
  column?: string
  note?: string
  createdAt: string
  updatedAt: string
  missing?: boolean
  thumb?: string
}

/** Op 白名单（`API-DATA.md` §3.3）；未知 type 一律 422。 */
export type Op =
  | { type: 'update-slide'; slideId: string; patch: Partial<Slide> }
  | { type: 'insert-slide'; after?: string; slide: Slide }
  | { type: 'delete-slide'; slideId: string }
  | { type: 'move-slide'; slideId: string; toIndex: number }
  | { type: 'duplicate-slide'; slideId: string; after?: string }
  | { type: 'set-layout'; slideId: string; layout: string; variant?: string }
  | { type: 'adopt-frame'; frameId: string }
  | { type: 'set-theme'; themeId: string; scope: 'deck' | 'slide'; slideId?: string }
  | { type: 'set-master'; masterId: string; scope: 'deck' | 'slide'; slideId?: string }
  | { type: 'split-slide'; slideId: string; at?: number }
  | { type: 'merge-slides'; slideIds: string[] }
  | { type: 'set-data'; metricId: string; value: number }
  | { type: 'set-title'; title: string }
  | { type: 'set-aspect'; aspect: Aspect }

export const OP_TYPES = [
  'update-slide',
  'insert-slide',
  'delete-slide',
  'move-slide',
  'duplicate-slide',
  'set-layout',
  'adopt-frame',
  'set-theme',
  'set-master',
  'split-slide',
  'merge-slides',
  'set-data',
  'set-title',
  'set-aspect',
] as const

/** `POST /projects/:id/ops` 的请求体。 */
export interface OpsRequest {
  baseRevision: number
  ops: Op[]
  actor?: Actor
}

export interface OpsResult {
  revision: number
  affected: string[]
}

export interface HistoryEntry {
  revision: number
  at: number
  actor: Actor
  opCount: number
  kind: 'ops' | 'patch' | 'undo' | 'restore' | 'create'
}

/** 列表条目：只放列表需要的字段，不放正文。 */
export interface ProjectSummary {
  id: string
  title: string
  kind: ProjectKind
  revision: number
  updatedAt: number
  slideCount: number
  thumbnail?: string
}

/** 列表分页信封：`nextCursor` 为 null 表示没有下一页。 */
export interface Page<T> {
  items: T[]
  nextCursor: string | null
}

export interface ExampleEntry {
  id: string
  title: string
  kind: ProjectKind
  summary?: string
  slides?: number
  aspect?: Aspect
  themeId?: string
  tags?: string[]
}

export interface GcReport {
  removed: number
  bytesFreed: number
  groups: Record<string, number>
}

export interface MigrationEntry {
  id: string
  source: 'dsh-ppt' | 'guizang-design'
  status: 'success' | 'skipped' | 'failed'
  message?: string
}

export interface MigrationReport {
  entries: MigrationEntry[]
  success: number
  skipped: number
  failed: number
}
