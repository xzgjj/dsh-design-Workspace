/**
 * 模型目录单测（P6 F3）：提供方清单只做摊平与容错，不编造模型。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { readModelProviders } from '../../lib/host/index.js'

test('没有 llm 服务时返回空清单', async () => {
  assert.deepEqual(await readModelProviders(undefined), [])
  assert.deepEqual(await readModelProviders({}), [])
})

test('按注册顺序摊平 provider 与模型，缺名用 id 兜底', async () => {
  const llm = {
    listProviders: () => [{ id: 'deepseek', name: 'DeepSeek' }, { id: 'local' }],
    listModels: async provider => (provider === 'deepseek'
      ? [{ id: 'v4', name: 'V4' }, { id: 'v4-flash' }]
      : [{ id: 'tiny' }]),
  }
  const providers = await readModelProviders(llm)
  assert.deepEqual(providers.map(item => item.name), ['DeepSeek', 'local'])
  assert.deepEqual(providers[0].models, [{ id: 'v4', name: 'V4' }, { id: 'v4-flash', name: 'v4-flash' }])
})

test('某个 provider 列模型失败时只让它自己空，别的不受影响', async () => {
  const llm = {
    listProviders: () => [{ id: 'needs-key' }, { id: 'ready' }],
    listModels: async provider => {
      if (provider === 'needs-key') throw new Error('credential required')
      return [{ id: 'm1' }]
    },
  }
  const providers = await readModelProviders(llm)
  assert.deepEqual(providers[0], { id: 'needs-key', name: 'needs-key', models: [] })
  assert.equal(providers[1].models.length, 1)
})

test('注册表读不出来时返回空清单而不是抛', async () => {
  const llm = { listProviders: () => { throw new Error('registry down') } }
  assert.deepEqual(await readModelProviders(llm), [])
})
