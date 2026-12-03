/**
 * 网页引擎：skill 缺失 → 仍出 HTML，但 degraded 明确；preview/export/check 各自有据。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createWebEngine, inspectWebSkills } from '../../lib/host/index.js'

test('缺 skill / 缺 Playwright：生成成功但标 degraded，不伪造长图', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-web-'))
  try {
    const engine = createWebEngine({ skillRoots: [join(dir, 'skills')], playwrightRoots: [join(dir, 'pw')] })
    const generated = await engine.generate({
      projectId: 'p1',
      outputDir: dir,
      brief: { title: '落地页', sections: ['首屏', '卖点'], styleId: 'editorial' },
    })
    assert.equal(generated.ok, true)
    assert.deepEqual(generated.files, ['page.html'])
    assert.equal(generated.degraded.includes('render-skill-missing'), true)
    assert.equal(generated.degraded.includes('playwright-missing'), true)

    const preview = await engine.preview({ projectId: 'p1', outputDir: dir })
    assert.equal(preview.available, true)
    assert.match(await readFile(generated.primary, 'utf8'), /<h1>落地页<\/h1>/)

    const exported = await engine.export({ projectId: 'p1', outputDir: dir })
    assert.deepEqual(exported.files, ['page.html'])
    assert.equal(exported.degraded.some(item => item.includes('长图/PDF 未生成')), true)

    const checked = await engine.check({ projectId: 'p1', outputDir: dir })
    assert.equal(checked.ok, true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('能力表如实：缺渲染链时 export=false，其余为真', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-web-'))
  try {
    const engine = createWebEngine({ skillRoots: [dir], playwrightRoots: [join(dir, 'pw')] })
    const probe = await engine.probe()
    assert.equal(probe.capabilities.generate, true)
    assert.equal(probe.capabilities.export, false)
    assert.equal(probe.capabilities.undo, false)
    assert.equal(probe.styles.available, true)
    assert.equal(probe.styles.themes.length, 3)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('skill 清单带中文说明，两层齐全', () => {
  const rows = inspectWebSkills({ skillRoots: [join(tmpdir(), 'nope')] })
  assert.equal(rows.length, 5)
  assert.deepEqual(rows.filter(row => row.layer === 'knowledge').map(row => row.name), ['web-design', 'design-core', 'design-taste-frontend', 'impeccable'])
  assert.equal(rows.find(row => row.name === 'guizang-page-skill').layer, 'render')
  for (const row of rows) {
    assert.equal(row.detected, false)
    assert.ok(row.label.length > 0 && row.purpose.length > 0)
  }
})
