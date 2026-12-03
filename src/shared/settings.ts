/**
 * 插件自己的设置（P6 F4）：只有四组，别把宿主已有的设置搬进来。
 *
 * 归一化一律"白名单 + 回落默认"：配置是用户手改也可能被旧版本写坏的文件，
 * 某个字段非法不该让整页设置打不开。非法值直接丢弃，不抛异常。
 */

/** 网页默认风格。 */
export const PAGE_STYLES = ['editorial', 'magazine', 'minimal'] as const
/** 画幅。 */
export const ASPECTS = ['16:9', '4:3'] as const
/** 版式密度。 */
export const DENSITIES = ['airy', 'balanced', 'compact'] as const
/** 导出格式。 */
export const EXPORT_FORMATS = ['html', 'pptx', 'pdf', 'png'] as const
/** 网页交付方式：右侧页签直出，或只给下载。 */
export const WEB_DELIVERIES = ['tab', 'download'] as const

export type PageStyle = (typeof PAGE_STYLES)[number]
export type Aspect = (typeof ASPECTS)[number]
export type Density = (typeof DENSITIES)[number]
export type ExportFormat = (typeof EXPORT_FORMATS)[number]
export type WebDelivery = (typeof WEB_DELIVERIES)[number]

/** 四组设置；`export` 是保留字，字段名用 `exporting` 避免调用方写 `settings.export`。 */
export interface PluginSettings {
  /** 新工程写入的目录；空串表示沿用数据根下的默认目录。 */
  saveRoot: string
  design: {
    pageStyle: PageStyle
    pptTheme: string
    aspect: Aspect
    density: Density
  }
  exporting: {
    format: ExportFormat
    outputDir: string
  }
  webDelivery: WebDelivery
}

/** 缺省值：与老版本行为一致（默认目录、编辑风、16:9、均衡密度、页签交付）。 */
export const DEFAULT_SETTINGS: PluginSettings = {
  saveRoot: '',
  design: { pageStyle: 'editorial', pptTheme: 'default', aspect: '16:9', density: 'balanced' },
  exporting: { format: 'html', outputDir: '' },
  webDelivery: 'tab',
}

/** 导出一份可安全修改的副本。 */
export function cloneSettings(settings: PluginSettings): PluginSettings {
  return {
    saveRoot: settings.saveRoot,
    design: { ...settings.design },
    exporting: { ...settings.exporting },
    webDelivery: settings.webDelivery,
  }
}

/** 取白名单内的字符串，否则回落。 */
function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

/** 取非空字符串；空串与空白都算"没填"。 */
function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback
}

/** 取对象，非对象给空对象。 */
function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

/**
 * 把任意输入归一化成完整设置。
 *
 * @param raw - 磁盘内容或 PATCH 收到的片段。
 * @param base - 片段合并的基底；默认取缺省值。
 * @returns 四个字段都合法的设置对象；永不抛。
 */
export function normalizeSettings(raw: unknown, base: PluginSettings = DEFAULT_SETTINGS): PluginSettings {
  const source = record(raw)
  const design = record(source.design)
  const exporting = record(source.exporting)
  return {
    // 目录允许显式清空（回到默认目录），所以用 typeof 判断而不是"非空才认"。
    saveRoot: typeof source.saveRoot === 'string' ? source.saveRoot : base.saveRoot,
    design: {
      pageStyle: pick(design.pageStyle, PAGE_STYLES, base.design.pageStyle),
      pptTheme: text(design.pptTheme, base.design.pptTheme),
      aspect: pick(design.aspect, ASPECTS, base.design.aspect),
      density: pick(design.density, DENSITIES, base.design.density),
    },
    exporting: {
      format: pick(exporting.format, EXPORT_FORMATS, base.exporting.format),
      outputDir: typeof exporting.outputDir === 'string' ? exporting.outputDir : base.exporting.outputDir,
    },
    webDelivery: pick(source.webDelivery, WEB_DELIVERIES, base.webDelivery),
  }
}
