/**
 * 模型目录客户端单测（`src/client/conversation/models.ts`）。
 *
 * 档位来自宿主适配器：这里只归一 `reasoning.efforts`，不写死 Off/低/中/高；
 * 缺字段或失败时按"没有档位"处理。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { findModel, listModels } from '../../lib/conversation-models.js'

test('解析 provider / model / 思考档与默认档', async () => {
  const providers = await listModels(async () => ({
    ok: true,
    json: async () => ({
      ok: true,
      data: {
        providers: [
          { id: 'xiaomi', name: 'MiMo', models: [{ id: 'mimo', name: 'MiMo-Pro', reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: '高', description: '更慢更准' }], defaultEffort: 'high' } }] },
          { id: 'bad', models: [] },
          { id: '', models: [] },
        ],
      },
    }),
  }))
  assert.deepEqual(providers.map(provider => provider.id), ['xiaomi', 'bad'])
  assert.deepEqual(providers[0].models[0].efforts.map(effort => effort.id), ['off', 'high'])
  assert.equal(providers[0].models[0].efforts[1].description, '更慢更准')
  assert.equal(providers[0].models[0].defaultEffort, 'high')
})

test('没有 reasoning 的模型 efforts 为空数组', async () => {
  const providers = await listModels(async () => ({ ok: true, json: async () => ({ ok: true, data: { providers: [{ id: 'p', models: [{ id: 'm' }] }] } }) }))
  assert.deepEqual(providers[0].models[0], { id: 'm', name: 'm', efforts: [], defaultEffort: null })
})

test('HTTP 失败抛错，交给界面降级', async () => {
  await assert.rejects(() => listModels(async () => ({ ok: false, status: 503, json: async () => null })), /models 503/)
})

test('findModel 命中与未命中', () => {
  const providers = [{ id: 'p', name: 'P', models: [{ id: 'm', name: 'M', efforts: [], defaultEffort: null }] }]
  assert.equal(findModel(providers, { provider: 'p', model: 'm' })?.name, 'M')
  assert.equal(findModel(providers, { provider: 'p', model: 'nope' }), null)
  assert.equal(findModel(providers, null), null)
})
