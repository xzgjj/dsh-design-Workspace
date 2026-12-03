/**
 * 预设声明：工具面恰好四类、无 mcp__、声明行与代码清单一一对应。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { PRESET_FILE, PRESET_TOOLS, assertToolSurface, presetDefinition, presetOrder, readPresetRows, ensurePreset } from '../../lib/host/index.js'

test('有花名册时「设计模式」排在已有条目之后', async () => {
  const registry = {
    resolve: async () => ({ id: 'x' }),
    register: async () => async () => undefined,
    list: async () => ({ presets: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }),
  }
  assert.equal(await presetOrder(registry), 4)
})

test('没有 list 或 list 失败时退回固定序位 7', async () => {
  const bare = { resolve: async () => ({ id: 'x' }), register: async () => async () => undefined }
  assert.equal(await presetOrder(bare), 7)
  const failing = { ...bare, list: async () => { throw new Error('roster down') } }
  assert.equal(await presetOrder(failing), 7)
})

test('登记时把算出的序位带进声明快照', async () => {
  const registered = []
  const registry = {
    resolve: async () => { throw new Error('absent') },
    register: async definition => { registered.push(definition); return async () => undefined },
    list: async () => ({ presets: [{ id: 'a' }, { id: 'b' }] }),
  }
  assert.equal(await ensurePreset(registry), 'des-design')
  assert.equal(registered[0].order, 3)
})

test('四类工具：file / goal / plan / skill，且包名不带 mcp', () => {
  assert.equal(PRESET_TOOLS.length, 4)
  assert.deepEqual(PRESET_TOOLS.map(row => row.family), ['file', 'goal', 'plan', 'skill'])
  assert.equal(PRESET_TOOLS.find(row => row.family === 'file').name, '@deepseek-ai/dsh-tool-str-replace-editor')
  assert.ok(PRESET_TOOLS.every(row => !row.name.startsWith('mcp__')))
})

test('声明行 = persona + 四类工具，顺序固定', () => {
  const definition = presetDefinition()
  assert.equal(definition.id, 'des-design')
  assert.equal(definition.plugins.length, 5)
  assert.equal(definition.plugins[0].id, 'persona')
  assert.deepEqual(definition.plugins.slice(1).map(row => row.id), PRESET_TOOLS.map(row => row.id))
})

test('工具面被污染时断言必须失败', () => {
  assert.doesNotThrow(() => assertToolSurface(['str_replace_editor', 'goal', 'plan', 'skill']))
  assert.throws(() => assertToolSurface(['str_replace_editor', 'goal', 'plan', 'skill', 'mcp__rea__search']), /工具面/)
  assert.throws(() => assertToolSurface(['mcp__rea__web_search']), /工具面/)
  assert.throws(() => assertToolSurface(['goal', 'plan']), /4 类/)
})

test('readPresetRows 只认顶层 id/name，不吃重复行', async () => {
  const home = await mkdtemp(join(tmpdir(), 'dsd-preset-'))
  try {
    await mkdir(join(home, '.agent-presets', 'des-design'), { recursive: true })
    await writeFile(join(home, PRESET_FILE), [
      '- id: persona',
      "  name: '@deepseek-ai/dsh-persona'",
      '- id: tool-goal',
      "  name: '@deepseek-ai/dsh-tool-goal'",
      '',
    ].join('\n'), 'utf8')
    assert.deepEqual(readPresetRows(home), [
      { id: 'persona', name: '@deepseek-ai/dsh-persona' },
      { id: 'tool-goal', name: '@deepseek-ai/dsh-tool-goal' },
    ])
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('声明文件不存在时返回 null，不抛', () => {
  assert.equal(readPresetRows(join(tmpdir(), 'dsd-no-such-home')), null)
})
