/**
 * 输出预算配置单测（`src/host/config.ts`）。
 *
 * 4096 对推理模型不够：思考阶段就能把预算烧完，回合以 `max-tokens` 结束、
 * 一个字都没输出。默认值因此抬到 8192，并允许 Loader 行覆盖；非法值必须
 * 回默认，超出区间必须钳住，不能把负数或天文数字直接传给 Provider。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { clampMaxTokens, DEFAULT_MAX_TOKENS, resolveConfig } from '../../lib/host-config.js'

test('默认输出预算是 8192', () => {
  assert.equal(DEFAULT_MAX_TOKENS, 8192)
  assert.equal(resolveConfig(undefined).maxTokens, 8192)
})

test('合法覆盖值原样保留', () => {
  assert.equal(clampMaxTokens(4096), 4096)
  assert.equal(resolveConfig({ maxTokens: 12000 }).maxTokens, 12000)
})

test('非法值回默认，越界值被钳住', () => {
  assert.equal(clampMaxTokens('8192'), 8192, '字符串不是合法数字，回默认')
  assert.equal(clampMaxTokens(undefined), 8192)
  assert.equal(clampMaxTokens(Number.NaN), 8192)
  assert.equal(clampMaxTokens(128), 1024)
  assert.equal(clampMaxTokens(1_000_000), 32768)
})
