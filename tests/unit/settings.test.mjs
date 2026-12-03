/**
 * 设置归一化单测（P6 F4）：非法值一律回落默认，不让坏字段把设置页打开时炸掉。
 */
import assert from 'node:assert/strict'
import test from 'node:test'

import { cloneSettings, DEFAULT_SETTINGS, normalizeSettings } from '../../lib/host/index.js'

test('缺省值就是四组默认，顺序与语义都在', () => {
  assert.equal(DEFAULT_SETTINGS.saveRoot, '')
  assert.equal(DEFAULT_SETTINGS.design.pageStyle, 'editorial')
  assert.equal(DEFAULT_SETTINGS.design.aspect, '16:9')
  assert.equal(DEFAULT_SETTINGS.exporting.format, 'html')
  assert.equal(DEFAULT_SETTINGS.webDelivery, 'tab')
})

test('白名单外的值静默回落到默认，不抛', () => {
  const settings = normalizeSettings({
    design: { pageStyle: 'neon', aspect: '21:9', density: 'packed' },
    exporting: { format: 'docx' },
    webDelivery: 'popup',
  })
  assert.equal(settings.design.pageStyle, 'editorial')
  assert.equal(settings.design.aspect, '16:9')
  assert.equal(settings.design.density, 'balanced')
  assert.equal(settings.exporting.format, 'html')
  assert.equal(settings.webDelivery, 'tab')
})

test('片段合并只改出现的字段，其余沿用基底', () => {
  const base = normalizeSettings({ saveRoot: '/data/design', design: { pptTheme: 'ink' } })
  const merged = normalizeSettings({ design: { density: 'compact' } }, base)
  assert.equal(merged.saveRoot, '/data/design')
  assert.equal(merged.design.pptTheme, 'ink')
  assert.equal(merged.design.density, 'compact')
})

test('目录字段允许被显式清空，而空白主题名等于"不改"', () => {
  const settings = normalizeSettings({ saveRoot: '', design: { pptTheme: '   ' } }, normalizeSettings({ saveRoot: '/x', design: { pptTheme: 'ink' } }))
  assert.equal(settings.saveRoot, '')
  assert.equal(settings.design.pptTheme, 'ink')
})

test('cloneSettings 是深拷贝，改副本不动默认值', () => {
  const copy = cloneSettings(DEFAULT_SETTINGS)
  copy.design.pageStyle = 'minimal'
  assert.equal(DEFAULT_SETTINGS.design.pageStyle, 'editorial')
})
