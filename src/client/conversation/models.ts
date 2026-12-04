/**
 * 模型目录客户端（对话页"模型 / 思考档"菜单）。
 *
 * 只读 `/des-design/api/rea/models`：provider → model → reasoning.efforts。
 * 档位由宿主的 LLM 适配器声明（Off / 低 / 中 / 高 或自定义），这里只做归一，
 * 不写死档位，也不替适配器判断某个模型是否支持思考。
 */

import type { FetchLike } from '../types.js'
import { REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

/** 一个思考档。 */
export interface EffortView {
  id: string
  name: string
  description: string | null
}

/** 一个模型；`reasoning` 缺失表示该模型不暴露思考档。 */
export interface ModelView {
  id: string
  name: string
  efforts: EffortView[]
  defaultEffort: string | null
}

/** 一个提供方。 */
export interface ProviderView {
  id: string
  name: string
  models: ModelView[]
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function normalizeModel(value: unknown): ModelView | null {
  const row = record(value)
  const id = str(row.id)
  if (id === '') return null
  const reasoning = record(row.reasoning)
  const efforts: EffortView[] = []
  for (const item of Array.isArray(reasoning.efforts) ? reasoning.efforts : []) {
    const effort = record(item)
    const effortId = str(effort.id)
    if (effortId === '') continue
    efforts.push({
      id: effortId,
      name: str(effort.name, effortId),
      description: typeof effort.description === 'string' ? effort.description : null,
    })
  }
  return {
    id,
    name: str(row.name, id),
    efforts,
    defaultEffort: typeof reasoning.defaultEffort === 'string' ? reasoning.defaultEffort : null,
  }
}

/** 读模型目录；失败抛错，由界面降级为"只显示默认模型"。 */
export async function listModels(fetchImpl: FetchLike): Promise<ProviderView[]> {
  const response = await fetchImpl(`${PREFIX}/models`, { cache: 'no-store' })
  if (!response.ok) throw new Error(`models ${response.status}`)
  const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
  if (payload?.ok !== true) throw new Error('models payload is not ok')
  const data = record(payload.data)
  const providers: ProviderView[] = []
  for (const item of Array.isArray(data.providers) ? data.providers : []) {
    const provider = record(item)
    const id = str(provider.id)
    if (id === '') continue
    const models: ModelView[] = []
    for (const model of Array.isArray(provider.models) ? provider.models : []) {
      const parsed = normalizeModel(model)
      if (parsed !== null) models.push(parsed)
    }
    providers.push({ id, name: str(provider.name, id), models })
  }
  return providers
}

/** 当前选择三元组；`effort` 为 null 表示跟随模型默认。 */
export interface ModelChoice {
  provider: string
  model: string
  effort: string | null
}

/** 在目录里找当前选择；找不到时返回 null。 */
export function findModel(providers: ProviderView[], choice: { provider: string; model: string } | null): ModelView | null {
  if (choice === null) return null
  for (const provider of providers) {
    if (provider.id !== choice.provider) continue
    for (const model of provider.models) if (model.id === choice.model) return model
  }
  return null
}
