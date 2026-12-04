/**
 * P27-7 端到端最小链路：建稿 → 改字（op）→ 出帧 → 视觉检查 → 导出三件 → 预览命中。
 *
 * 用真实 dsh-ppt 引擎与真实 PptService；没有引擎就跳过，避免在无桌面的机器上硬红。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createEngine, createProject, LiveDeckService, readProject, reviewDeck, applyProjectOps } from '../../lib/host/index.js'
import { PptService } from '../../lib/host/index.js'
import { artifactLine, missingFormats } from '../../lib/host/index.js'

const ENGINE_ROOT = 'C:/Users/72440/.dsh/profiles/desktop/node_modules/dsh-ppt'
const noEngine = !existsSync(ENGINE_ROOT) && '本机没有 dsh-ppt 引擎'

/** 三页稿：封面 + 要点 + KPI，覆盖常见槽位。 */
const DECK = {
  version: 1, schemaVersion: 1, deckId: 'flow', revision: 1, title: '端到端最小链路', theme: 'swiss', language: 'zh', motion: 'fade',
  assets: [], history: [],
  slides: [
    { id: 's1', layout: 'cover', title: '端到端最小链路', kicker: 'P27-7', subtitle: '建稿到导出' },
    { id: 's2', layout: 'bullets', title: '三个改造点', items: [{ text: '冲突横幅' }, { text: '导入旧稿' }, { text: '缩比公式' }] },
    { id: 's3', layout: 'kpi', title: '关键指标', metrics: [{ label: '页面', value: '3' }] },
  ],
  slideCount: 3,
}

test('建稿→改字→帧→检查→导出三件→预览：一条链跑完', { skip: noEngine }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-flow-'))
  try {
    const engine = createEngine({ roots: [ENGINE_ROOT] })
    assert.equal((await engine.probe()).ok, true, '引擎必须可用才跑这条链路')

    // 1. 建稿（等价于首页「立即生成演示文稿」落库）。
    const project = await createProject({ dataDir: dir, kind: 'ppt', title: '端到端最小链路', deck: DECK })
    const id = project.meta.id

    // 2. 改字：走 op 事务，版本必须递增。
    const changed = await applyProjectOps(dir, id, project.meta.revision, [
      { type: 'update-slide', slideId: 's2', patch: { title: '三个改造点（已改名）' } },
    ])
    assert.equal(changed.revision, project.meta.revision + 1)

    // 3. 出帧：桥内联、能定位到第 2 页。
    const live = new LiveDeckService(dir, engine)
    const html = await live.frameHtml(id)
    assert.ok(html.includes('dsd-ppt'), '画面必须带桥')
    assert.ok(html.includes('三个改造点（已改名）'), '新帧要含改后的标题')

    // 4. 视觉检查：读完的稿不该有 error。
    const after = await readProject(dir, id, 'full')
    const reviewed = reviewDeck(after.deck)
    assert.equal(reviewed.counts.error, 0, `检查不应有必须修项：${JSON.stringify(reviewed.issues)}`)

    // 5. 导出三件：html / pptx / json 都要落地。
    const service = new PptService(dir, engine)
    const exported = await service.exportDeck(id)
    assert.ok(Array.isArray(exported.files) && exported.files.length >= 2, '至少要有 html + 一种可编辑产物')
    const formats = exported.files.map(file => artifactLine(file).format)
    assert.ok(formats.includes('html'), '必须有 html')
    assert.ok(formats.includes('pptx'), '必须有 pptx')
    assert.ok(formats.includes('json'), '必须有 json')
    assert.deepEqual(missingFormats(exported.files), [], '三件不应缺件')
    for (const file of exported.files) assert.ok(file.bytes > 0, `${file.name} 不能是空文件`)

    // 6. 预览：导出后能按 revision 命中 HTML。
    const preview = await service.previewHtml(id)
    assert.ok(typeof preview === 'string' && preview.length > 1000, '预览要返回真实 HTML')
    assert.ok(preview.includes('三个改造点（已改名）'), '预览要反映最新一版')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
