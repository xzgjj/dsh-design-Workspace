/**
 * 模型目录（P6 F3 / P14）：把宿主 `llm` 服务的 provider、模型与思考档摊平。
 *
 * 模型清单是"能问到就问"：某些 provider 需要凭证或端点才肯列模型，
 * 问不到就只显示 provider 本身，**不**让整个模型选择器报废。
 *
 * 思考档来自 `resolveModelInfo(provider, model)` 的 `reasoning.efforts`，
 * 由宿主的 LLM 适配器声明；本插件只透传，不写死档位。
 */

import type { ModelProviderView } from '../host-seam.js'

/** 宿主 `llm` 服务里本插件用到的三面；缺一个就降级。 */
export interface LlmCatalogLike {
  listProviders?(): Array<{ id: string; name?: string }>
  listModels?(provider: string): Promise<readonly { id: string; name?: string }[]>
  resolveModelInfo?(provider: string, model: string, signal?: AbortSignal): Promise<{
    reasoning?: {
      efforts?: readonly { id: string; name?: string; description?: string }[]
      defaultEffort?: string
    }
  }>
}

/** 一个思考档；`id` 是适配器 id，`name` 是界面名。 */
export interface EffortView {
  id: string
  name: string
  description: string | null
}

/** 摊平后的模型：多带一列思考档。 */
export interface ModelView {
  id: string
  name: string
  reasoning?: { efforts: EffortView[]; defaultEffort?: string }
}

/** 摊平后的 provider。 */
export interface ProviderView {
  id: string
  name: string
  models: ModelView[]
}

/** provider 的稳定展示名：宿主没给就用 id，绝不编造。 */
function displayName(id: string, name: string | undefined): string {
  return typeof name === 'string' && name.trim() !== '' ? name : id
}

/** 读一个模型的思考档；适配器不支持或读取失败时返回 undefined。 */
async function readReasoning(
  llm: LlmCatalogLike,
  provider: string,
  model: string,
): Promise<ModelView['reasoning']> {
  if (llm.resolveModelInfo === undefined) return undefined
  try {
    const info = await llm.resolveModelInfo(provider, model)
    const reasoning = info.reasoning
    if (reasoning === undefined || !Array.isArray(reasoning.efforts) || reasoning.efforts.length === 0) return undefined
    const efforts: EffortView[] = []
    for (const effort of reasoning.efforts) {
      if (typeof effort.id !== 'string' || effort.id === '') continue
      efforts.push({
        id: effort.id,
        name: typeof effort.name === 'string' && effort.name !== '' ? effort.name : effort.id,
        description: typeof effort.description === 'string' ? effort.description : null,
      })
    }
    if (efforts.length === 0) return undefined
    return {
      efforts,
      ...(typeof reasoning.defaultEffort === 'string' ? { defaultEffort: reasoning.defaultEffort } : {}),
    }
  } catch {
    // 思考档是增强信息：读不到就让该模型"没有档位"，不影响路由本身。
    return undefined
  }
}

/**
 * 读 provider、模型与思考档。
 *
 * @param llm - 宿主 `llm` 服务；缺失或没有 `listProviders` 时返回空清单。
 * @returns 按宿主注册顺序排列的 provider 列表；单个 provider 列模型失败只让它自己的 `models` 为空。
 */
export async function readModelProviders(llm: LlmCatalogLike | undefined): Promise<ModelProviderView[]> {
  if (llm?.listProviders === undefined) return []
  let providers: Array<{ id: string; name?: string }>
  try {
    providers = llm.listProviders()
  } catch {
    // 注册表都读不出来时，模型选择器应当显示"没有可用提供方"，而不是抛到页面上。
    return []
  }
  const listModels = llm.listModels
  const groups: ProviderView[] = await Promise.all(
    providers.map(async provider => {
      let models: ModelView[] = []
      if (listModels !== undefined) {
        try {
          const rows = await listModels.call(llm, provider.id)
          models = await Promise.all(rows.map(async model => {
            const reasoning = await readReasoning(llm, provider.id, model.id)
            return {
              id: model.id,
              name: displayName(model.id, model.name),
              ...(reasoning === undefined ? {} : { reasoning }),
            }
          }))
        } catch {
          // 需要凭证的 provider 常在列模型时失败；保留 provider 行，交给用户自己去配置。
          models = []
        }
      }
      return { id: provider.id, name: displayName(provider.id, provider.name), models }
    }),
  )
  return groups
}
