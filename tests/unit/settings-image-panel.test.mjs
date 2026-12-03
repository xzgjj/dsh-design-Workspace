/**
 * 生图面板的载荷语义单测（P11 界面侧）。
 *
 * 组件本身不渲染；只锁最容易出错的一条：密钥"空串不改、输入才带"。
 * 这条语义和 `/media` 的 PATCH 对得上，写错会导致用户一保存就清空密钥。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { imagePatchOf } from '../../lib/settings-image-panel.js'

const base = {
 enabled: true,
 source: 'http',
 protocol: 'openai',
 baseUrl: 'https://api.example.com/v1',
 model: 'gpt-image-1',
 size: '1536x1024',
 quality: '',
 apiKey: '',
 hasKey: true,
}

test('密钥留空时不带 apiKey，避免误清', () => {
 const payload = imagePatchOf({ ...base })
 assert.equal('apiKey' in payload, false)
 assert.equal(payload.enabled, true)
 assert.equal(payload.protocol, 'openai')
})

test('输入密钥时去掉首尾空白再提交', () => {
 const payload = imagePatchOf({ ...base, apiKey: '  sk-test  ' })
 assert.equal(payload.apiKey, 'sk-test')
})

test('其它字段原样透传，不夹带 hasKey', () => {
 const payload = imagePatchOf({ ...base, quality: 'high' })
 assert.equal(payload.quality, 'high')
 assert.equal('hasKey' in payload, false)
})
