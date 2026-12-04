/**
 * 输出预算配置单测（`src/host/config.ts`）。
 *
 * 推理模型会把预算先花在思考上，插件硬编码的 8192 曾把回合逼成空 `max-tokens`。
 * 缺省因此不传，让 Harness 用模型自己的 `defaultMaxTokens`（DeepSeek 256000）；
 * 只有显式配置才覆盖，非法值不传，越界值钳住。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { clampMaxTokens, resolveConfig } from '../../lib/host-config.js'

test('缺省不设置输出预算，交给 Harness 决定', () => {
  assert.equal(clampMaxTokens(undefined), undefined)
  assert.equal(resolveConfig(undefined).maxTokens, undefined)
  assert.equal('maxTokens' in resolveConfig({}), false)
})

test('合法覆盖值原样保留，32768 不再被旧上限截断', () => {
  assert.equal(clampMaxTokens(4096), 4096)
  assert.equal(resolveConfig({ maxTokens: 12000 }).maxTokens, 12000)
  assert.equal(clampMaxTokens(32768), 32768)
  assert.equal(clampMaxTokens(256000), 256000)
})

test('非法值不传，越界值被钳住', () => {
  assert.equal(clampMaxTokens('8192'), undefined, '字符串不是合法数字，不能传')
  assert.equal(clampMaxTokens(Number.NaN), undefined)
  assert.equal(clampMaxTokens(128), 1024)
  assert.equal(clampMaxTokens(1_000_000), 256000)
})
