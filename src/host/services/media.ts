/**
 * 生图接入与"设计前资源规划"（P11）。
 *
 * 契约照抄 `dsh-media-desk` 的语义（source / protocol / baseUrl / model / size /
 * quality + 密钥空串不修改），但不 import 它的代码：它是独立插件，我们只共
 * 享一份约定。密钥读接口只回 `hasKey`，正文与日志里永不出现明文。
 *
 * `/plan/assets` 是设计开始前的资源盘点：先看本地有没有图，再看能不能产图，
 * 最后给一个可执行建议。判断依据只有事实（文件、配置），不做"模型猜图"。
 */

import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { IMAGE_PROTOCOLS, IMAGE_SOURCES, toImageView, type ImageSettingsView } from '../../shared/settings.js'
import { DesDesignError } from '../errors.js'
import { projectPath } from '../storage/paths.js'
import type { SettingsStore } from './settings-store.js'

/** `/media/probe` 的结果：逐项说明哪一环没配好。 */
export interface MediaProbeView {
  ok: boolean
  checks: { endpoint: boolean; model: boolean; key: boolean; enabled: boolean }
  reason: string | null
}

/** 资源规划里找到的一张本地图。 */
export interface LocalImage {
  name: string
  path: string
  bytes: number
}

/** `/plan/assets` 的结果：界面按 `recommendation` 决定下一步。 */
export interface AssetPlanView {
  projectId: string | null
  localImages: LocalImage[]
  canGenerate: boolean
  recommendation: 'use-local' | 'generate' | 'ask-user'
  reason: string
}

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
const MAX_LOCAL_IMAGES = 200

/** 三档建议：有本地图就复用，没有但能生成就生成，两者都无就回头问用户。 */
function planOf(localImages: LocalImage[], canGenerate: boolean): { recommendation: AssetPlanView['recommendation']; reason: string } {
 if (localImages.length > 0) {
  return { recommendation: 'use-local', reason: `工程里已有 ${localImages.length} 张本地图，优先复用，不必再生成。` }
 }
 if (canGenerate) {
  return { recommendation: 'generate', reason: '没有本地图，但生图接入可用；需要配图时按这批配置出图。' }
 }
 return { recommendation: 'ask-user', reason: '没有本地图，生图也未接入；先确认是否要配图，或在模型助手里接通生图。' }
}

function planView(
 projectId: string | null,
 localImages: LocalImage[],
 canGenerate: boolean,
 recommendation: AssetPlanView['recommendation'],
 reason: string,
): AssetPlanView {
 return { projectId, localImages, canGenerate, recommendation, reason }
}

/**
 * 生图设置与资源规划。
 *
 * @param store - 设置落盘（复用同一份 settings.json）。
 * @param dataDir - 数据根；工程资产从 `<dataDir>/projects/<id>/assets` 读。
 */
export class MediaService {
  constructor(
    private readonly store: SettingsStore,
    private readonly dataDir: string,
  ) {}

  /** 读生图配置（脱敏）。 */
  async view(): Promise<ImageSettingsView> {
    const settings = await this.store.read()
    return toImageView(settings.image)
  }

  /**
   * 写生图配置。
   *
   * `apiKey` 为空串表示"不改"，`clearKey: true` 才清掉；与 media-desk 的语义一致。
   */
  async patch(body: unknown): Promise<ImageSettingsView> {
    const source = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
    const partial: Record<string, unknown> = {}
    for (const key of ['enabled', 'source', 'protocol', 'baseUrl', 'model', 'size', 'quality'] as const) {
      if (source[key] !== undefined) partial[key] = source[key]
    }
    if (typeof partial.source === 'string' && !IMAGE_SOURCES.some(item => item === partial.source)) {
      throw new DesDesignError('BAD_REQUEST', `生图来源不支持：${String(partial.source)}`)
    }
    if (typeof partial.protocol === 'string' && !IMAGE_PROTOCOLS.some(item => item === partial.protocol)) {
      throw new DesDesignError('BAD_REQUEST', `生图协议不支持：${String(partial.protocol)}`)
    }
    if (source.clearKey === true) partial.apiKey = ''
    else if (typeof source.apiKey === 'string' && source.apiKey !== '') partial.apiKey = source.apiKey
    const next = await this.store.patch({ image: partial })
    return toImageView(next.image)
  }

  /** 本地校验：四项都齐才算可用；不发起真实生成，避免探测就花钱。 */
  async probe(): Promise<MediaProbeView> {
    const view = await this.view()
    const endpoint = view.baseUrl.startsWith('http://') || view.baseUrl.startsWith('https://') || view.source === 'tool'
    const model = view.model.trim() !== ''
    const key = view.hasKey || view.source === 'tool' || (view.protocol === 'openai' && view.baseUrl.includes('localhost'))
    const checks = { endpoint, model, key, enabled: view.enabled }
    const missing = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name)
    return {
      ok: missing.length === 0,
      checks,
      reason: missing.length === 0 ? null : `未就绪：${missing.join(' / ')}`,
    }
  }

  /**
   * 设计开始前的资源盘点。
   *
   * @param projectId - 可选；给了就扫它的 `assets/`，没给只看配置。
   */
  async plan(projectId: string | null): Promise<AssetPlanView> {
    const image = await this.view()
    const canGenerate = image.enabled && image.baseUrl.trim() !== '' && image.model.trim() !== '' && (image.hasKey || image.source === 'tool')
    const localImages = projectId === null ? [] : await this.listAssets(projectId)
    const pick = planOf(localImages, canGenerate)
    return planView(projectId, localImages, canGenerate, pick.recommendation, pick.reason)
  }

  /** 扫工程资产目录；目录不存在按"没有图"处理，不报错。 */
  private async listAssets(projectId: string): Promise<LocalImage[]> {
    const dir = join(projectPath(this.dataDir, projectId), 'assets')
    let names: string[]
    try {
      names = await readdir(dir)
    } catch {
      // 新工程还没有 assets 目录，这是正常状态。
      return []
    }
    const items: LocalImage[] = []
    for (const name of names.slice(0, MAX_LOCAL_IMAGES)) {
      const dot = name.lastIndexOf('.')
      if (dot === -1 || !IMAGE_EXTENSIONS.has(name.slice(dot).toLowerCase())) continue
      const path = join(dir, name)
      try {
        const info = await stat(path)
        if (info.isFile()) items.push({ name, path, bytes: info.size })
      } catch {
        // 读不到的单张不阻断整份规划。
      }
    }
    return items
  }
}
