/**
 * 模型目录（P6 F3）：把宿主 `llm` 服务的 provider 与模型摊平成工作台能显示的清单。
 *
 * 模型清单是"能问到就问"：某些 provider 需要凭证或端点才肯列模型，
 * 问不到就只显示 provider 本身，**不**让整个模型选择器报废。
 */

import type { ModelProviderView } from '../../vendor/rea/shared/contract.js'

/** 宿主 `llm` 服务里本插件用到的两面；缺一个就降级。 */
export interface LlmCatalogLike {
  listProviders?(): Array<{ id: string; name?: string }>
  listModels?(provider: string): Promise<readonly { id: string; name?: string }[]>
}

/** provider 的稳定展示名：宿主没给就用 id，绝不编造。 */
function displayName(id: string, name: string | undefined): string {
  return typeof name === 'string' && name.trim() !== '' ? name : id
}

/**
 * 读 provider 与模型。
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
  return Promise.all(
    providers.map(async provider => {
      let models: Array<{ id: string; name: string }> = []
      if (listModels !== undefined) {
        try {
          models = (await listModels.call(llm, provider.id)).map(model => ({
            id: model.id,
            name: displayName(model.id, model.name),
          }))
        } catch {
          // 需要凭证的 provider 常在列模型时失败；保留 provider 行，交给用户自己去配置。
          models = []
        }
      }
      return { id: provider.id, name: displayName(provider.id, provider.name), models }
    }),
  )
}
