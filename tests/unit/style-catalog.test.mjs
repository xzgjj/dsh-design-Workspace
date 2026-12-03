/**
 * 样式目录：只读引擎能力（24 主题 / 20 蓝图 / 20 范本），不复制数据。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { createEngine, createPptAdapter } from '../../lib/host/index.js'

function moduleWithCatalog(themes = 24, blueprints = 20, templates = 20) {
  return {
    async buildDeckAsync() {
      return { ok: true, deckId: 'd', revision: 1, slideCount: 1, files: { html: '', pptx: '', json: '' } }
    },
    readDeckProject() {
      return {}
    },
    async editDeck() {
      return {}
    },
    async undoDeck() {
      return {}
    },
    async renderDeck() {
      return {}
    },
    checkDeck() {
      return { ok: true }
    },
    listThemes() {
      return Array.from({ length: themes }, (_, index) => ({ id: `t${index}`, name: `主题${index}`, mood: '克制' }))
    },
    listMasterPresets() {
      return Array.from({ length: blueprints }, (_, index) => ({ id: `b${index}`, name: `蓝图${index}`, sourceStyle: 'swiss' }))
    },
    listTemplates() {
      return Array.from({ length: templates }, (_, index) => ({ id: `s${index}`, name: `范本${index}` }))
    },
  }
}

test('styles 透传引擎清单：24 / 20 / 20，并保留 mood 作说明', async () => {
  const engine = createEngine({ moduleOverride: moduleWithCatalog() })
  const catalog = await engine.styles()
  assert.equal(catalog.available, true)
  assert.equal(catalog.themes.length, 24)
  assert.equal(catalog.blueprints.length, 20)
  assert.equal(catalog.templates.length, 20)
  assert.equal(catalog.themes[0].note, '克制')
  assert.equal(catalog.reason, null)
})

test('引擎没暴露清单时 available=false 并给原因，不假装空列表', async () => {
  const module = moduleWithCatalog()
  delete module.listThemes
  delete module.listMasterPresets
  delete module.listTemplates
  const engine = createEngine({ moduleOverride: module })
  const catalog = await engine.styles()
  assert.equal(catalog.available, false)
  assert.deepEqual(catalog.themes, [])
  assert.match(catalog.reason, /没有暴露样式清单/)
})

test('PPT 适配器 probe 把样式能力算进 capabilities', async () => {
  const adapter = createPptAdapter(createEngine({ moduleOverride: moduleWithCatalog() }))
  const probe = await adapter.probe()
  assert.equal(probe.ok, true)
  assert.equal(probe.capabilities.styles, true)
  assert.equal(probe.capabilities.generate, true)
  assert.equal(probe.styles.themes.length, 24)
})
