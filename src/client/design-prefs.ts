/**
 * 设计偏好（S0.5 设置页"设计"分栏 / S2 新建弹窗预填）。
 *
 * 存在 `localStorage`：这些是"这台机器上的默认值"，不写进工程载荷，
 * 也不改宿主全局配置（红线 6：不写全局环境）。读写都做异常兜底 ——
 * 隐私模式里 localStorage 抛错时退回默认值，页面照常可用。
 */

export type Density = 'airy' | 'balanced' | 'compact'
export type MotionPref = 'full' | 'reduced'

export interface DesignPrefs {
  /** 网页默认风格 id（与 PAGE_STYLES 对齐）。 */
  pageStyle: string
  /** PPT 默认主题 id；`default` 表示交给引擎导演匹配。 */
  pptTheme: string
  /** 默认密度。 */
  density: Density
  /** 动效偏好；`reduced` 与系统 prefers-reduced-motion 等价。 */
  motion: MotionPref
  /** 对话默认模型路由；`null` 表示交给宿主默认模型。 */
  modelRoute: { provider: string; model: string } | null
  /** 思考档 id（由宿主适配器声明）；`null` 表示跟随模型默认。 */
  reasoningEffort: string | null
  /** 导出默认目录；空串表示跟随工程默认 `<projectDir>/exports`。 */
  exportDir: string
}

const DEFAULT_PREFS: DesignPrefs = { pageStyle: 'editorial', pptTheme: 'default', density: 'balanced', motion: 'full', modelRoute: null, reasoningEffort: null, exportDir: '' }

const KEY = 'dsd.design.prefs'

function pick(storage: Storage | undefined): Storage | null {
  if (storage !== undefined) return storage
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/**
 * 读偏好；字段非法时逐项落回默认，不整份丢弃。
 *
 * @param storage - 可注入的 storage（测试）。
 */
export function readPrefs(storage?: Storage): DesignPrefs {
  const box = pick(storage)
  if (box === null) return { ...DEFAULT_PREFS }
  try {
    const raw = JSON.parse(box.getItem(KEY) ?? '{}') as Partial<DesignPrefs>
    return {
      pageStyle: typeof raw.pageStyle === 'string' && raw.pageStyle !== '' ? raw.pageStyle : DEFAULT_PREFS.pageStyle,
      pptTheme: typeof raw.pptTheme === 'string' && raw.pptTheme !== '' ? raw.pptTheme : DEFAULT_PREFS.pptTheme,
      density: raw.density === 'airy' || raw.density === 'compact' ? raw.density : 'balanced',
      motion: raw.motion === 'reduced' ? 'reduced' : 'full',
      modelRoute: routeOf(raw.modelRoute),
      reasoningEffort: typeof raw.reasoningEffort === 'string' && raw.reasoningEffort !== '' ? raw.reasoningEffort : null,
      exportDir: typeof raw.exportDir === 'string' ? raw.exportDir : '',
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

/** 模型路由只认 `{provider, model}` 两个非空字符串；其它形状一律当"未指定"。 */
function routeOf(value: unknown): DesignPrefs['modelRoute'] {
  if (typeof value !== 'object' || value === null) return null
  const item = value as Record<string, unknown>
  if (typeof item.provider !== 'string' || item.provider === '') return null
  if (typeof item.model !== 'string' || item.model === '') return null
  return { provider: item.provider, model: item.model }
}

/**
 * 写偏好；存储不可用时静默失败（设置页会标"仅本次会话生效"）。
 *
 * @returns 是否真的写进去了。
 */
export function writePrefs(prefs: DesignPrefs, storage?: Storage): boolean {
  const box = pick(storage)
  if (box === null) return false
  try {
    box.setItem(KEY, JSON.stringify(prefs))
    return true
  } catch {
    return false
  }
}

/** 三档密度的中文说明，设置页与新建弹窗共用。 */
export const DENSITY_LABELS: Record<Density, string> = {
  airy: '疏朗 · 留白多，适合叙事',
  balanced: '均衡 · 常规汇报',
  compact: '紧凑 · 信息密度高',
}
