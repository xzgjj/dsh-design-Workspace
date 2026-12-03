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
/** 生图接入的来源：HTTP 直连提供方，或宿主已有工具。 */
export const IMAGE_SOURCES = ['http', 'tool'] as const
/** 生图协议：OpenAI 兼容、百炼同步、万相异步。与 dsh-media-desk 同名同义，不互相 import。 */
export const IMAGE_PROTOCOLS = ['openai', 'bailian', 'wan'] as const

export type PageStyle = (typeof PAGE_STYLES)[number]
export type Aspect = (typeof ASPECTS)[number]
export type Density = (typeof DENSITIES)[number]
export type ExportFormat = (typeof EXPORT_FORMATS)[number]
export type WebDelivery = (typeof WEB_DELIVERIES)[number]
export type ImageSource = (typeof IMAGE_SOURCES)[number]
export type ImageProtocol = (typeof IMAGE_PROTOCOLS)[number]

/** 生图接入：设计开始前的资源规划与产图都读这一组。 */
export interface ImageSettings {
  enabled: boolean
  source: ImageSource
  protocol: ImageProtocol
  baseUrl: string
  model: string
  /** 形如 `1536x1024`；空串表示用提供方默认。 */
  size: string
  quality: string
  /** 密钥；读接口只回 `hasKey`，永远不回明文。 */
  apiKey: string
}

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
  /** 生图接入；默认关闭，接入后设计前的资源规划才有"能产图"这一项。 */
  image: ImageSettings
}

/** 缺省值：与老版本行为一致（默认目录、编辑风、16:9、均衡密度、页签交付）。 */
export const DEFAULT_SETTINGS: PluginSettings = {
  saveRoot: '',
  design: { pageStyle: 'editorial', pptTheme: 'default', aspect: '16:9', density: 'balanced' },
  exporting: { format: 'html', outputDir: '' },
  webDelivery: 'tab',
  image: { enabled: false, source: 'http', protocol: 'openai', baseUrl: '', model: '', size: '1536x1024', quality: '', apiKey: '' },
}

/** 导出一份可安全修改的副本。 */
export function cloneSettings(settings: PluginSettings): PluginSettings {
  return {
    saveRoot: settings.saveRoot,
    design: { ...settings.design },
    exporting: { ...settings.exporting },
    webDelivery: settings.webDelivery,
    image: { ...settings.image },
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
  const image = record(source.image)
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
    image: {
      enabled: typeof image.enabled === 'boolean' ? image.enabled : base.image.enabled,
      source: pick(image.source, IMAGE_SOURCES, base.image.source),
      protocol: pick(image.protocol, IMAGE_PROTOCOLS, base.image.protocol),
      baseUrl: typeof image.baseUrl === 'string' ? image.baseUrl : base.image.baseUrl,
      model: typeof image.model === 'string' ? image.model : base.image.model,
      size: typeof image.size === 'string' ? image.size : base.image.size,
      quality: typeof image.quality === 'string' ? image.quality : base.image.quality,
      // 空串就是"没有密钥"；"空串不改"的语义由 `/media` 的 PATCH 层负责，
      // 归一化层不再回退 base，否则 `clearKey` 永远清不掉。
      apiKey: typeof image.apiKey === 'string' ? image.apiKey : base.image.apiKey,
    },
  }
}

/** 给界面看的生图视图：按键存在性，不泄露明文。 */
export interface ImageSettingsView extends Omit<ImageSettings, 'apiKey'> {
  hasKey: boolean
}

/** 把设置里的生图组转成可对外返回的视图。 */
export function toImageView(settings: ImageSettings): ImageSettingsView {
  const { apiKey, ...rest } = settings
  return { ...rest, hasKey: apiKey !== '' }
}
