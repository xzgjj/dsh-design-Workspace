/**
 * 卡片工位真引擎（P22）集成测试：工程 → 写整组 → 真渲染 → 读回。
 *
 * 用真实 `createDataApp` 建工程（保证载荷与版本口径一致），再用 `StationService`
 * 走引擎入口；最后用假 agent 上下文验证 `card_group_read/update` 两个工具的行为。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createDataApp } from '../../lib/host/index.js'
import { StationService } from '../../lib/stations.js'
import { registerCardTools } from '../../lib/card-tools.js'

const STATUS = {
  app: 'des-design', packageVersion: '0.1.0', contractVersion: 1, adapterVersion: 0,
  engine: { ok: false, root: null, packageVersion: null, capabilities: {} },
  agent: { available: false }, model: { current: null },
  skills: { ppt: false, page: false, card: false, humanizer: false, voice: false },
  queue: { running: 0, queued: 0 }, disk: { freeBytes: 1 }, capabilities: ['entry', 'status'],
}

async function createProject(app, kind, title) {
  const response = await app.fetch(new Request('http://127.0.0.1/des-design/api/projects', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, title }),
  }))
  assert.equal(response.status, 201)
  const body = await response.json()
  assert.equal(body.ok, true)
  return body.data.meta.id
}

/** 目录布局属于仓储实现，测试不去猜：递归找到 `<id>` 目录与 cards.html。 */
async function projectDirOf(dataDir, id) {
  const entries = await readdir(dataDir, { recursive: true })
  for (const entry of entries) {
    if (entry.split(/[\\/]/).pop() !== id) continue
    const full = join(dataDir, entry)
    if ((await stat(full)).isDirectory()) return full
  }
  throw new Error(`找不到工程目录 ${id}`)
}

async function cardsHtmlOf(dataDir) {
  const entries = await readdir(dataDir, { recursive: true })
  const hit = entries.find(entry => entry.split(/[\\/]/).pop() === 'cards.html')
  assert.ok(hit !== undefined, '必须落 cards.html')
  return await readFile(join(dataDir, hit), 'utf8')
}

const PLAN = {
  title: '为什么要做卡片工位',
  aspect: '3:4',
  theme: 'ikb',
  cards: [
    { layout: 'cover', title: '卡片不是截图', body: '是一份可再编辑的资产' },
    { layout: 'point', title: '三个变化', body: '模型直接写\n引擎真渲染\n版本可回退' },
    { layout: 'end', title: '先跑通再美化', body: '' },
  ],
}

test('写整组：升版本、落 cards.html、读回一致', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-card-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  try {
    const id = await createProject(app, 'card', '卡片样张')
    const station = new StationService(dataDir)
    const before = await station.readCards(id)
    const written = await station.writeCards(id, PLAN)
    assert.equal(written.ok, true)
    assert.equal(written.files[0], 'cards.html')
    assert.deepEqual(written.warnings, [])
    assert.ok(written.revision > before.revision)

    const html = await cardsHtmlOf(dataDir)
    assert.match(html, /@page\{size:1080px 1440px;margin:0\}/)
    assert.match(html, /data-theme="ikb"/)
    assert.equal((html.match(/data-layout=/g) ?? []).length, 3)

    const after = await station.readCards(id)
    assert.equal(after.set.theme, 'ikb')
    assert.equal(after.set.cards.length, 3)
    assert.equal(after.set.cards[1].layout, 'point')

    const preview = await station.cardsPreview(id)
    assert.equal(preview.available, true)
    assert.equal(preview.revision, written.revision)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('未知主题降级为墨黑经典，warnings 如实返回', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-card-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  try {
    const id = await createProject(app, 'card', '降级样张')
    const station = new StationService(dataDir)
    const written = await station.writeCards(id, { ...PLAN, theme: 'neon', aspect: '16:9' })
    assert.ok(written.warnings.length >= 2)
    const html = await cardsHtmlOf(dataDir)
    assert.match(html, /data-theme="ink-classic"/)
    assert.match(html, /@page\{size:1080px 1440px/)
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('非卡片工程写卡片：明确拒绝而不是写坏别的工位', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-card-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  try {
    const id = await createProject(app, 'page', '网页工程')
    const station = new StationService(dataDir)
    await assert.rejects(() => station.writeCards(id, PLAN), error => error.code === 'OP_UNSUPPORTED')
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})

test('card_group_read / card_group_update：工具返回 JSON，失败不抛', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'dsd-card-'))
  const app = createDataApp(dataDir, async () => STATUS, { get: () => undefined })
  try {
    const id = await createProject(app, 'card', '工具样张')
    const station = new StationService(dataDir)
    const registered = []
    const ctx = { tools: { register: definition => registered.push(definition) } }
    registerCardTools(ctx, { dataDir, station, projectDir: await projectDirOf(dataDir, id) })
    assert.deepEqual(registered.map(item => item.name).sort(), ['card_group_read', 'card_group_update'])

    const read = JSON.parse(await registered[0].execute({}))
    assert.equal(read.set.aspect, '3:4')

    const update = JSON.parse(await registered[1].execute({ cards: PLAN.cards, theme: 'forest-ink' }))
    assert.equal(update.ok, true)
    assert.equal(update.primary, 'exports/cards.html')

    const bad = JSON.parse(await registered[1].execute({ cards: 'not-an-array' }))
    assert.equal(bad.ok, true, '归一化兜底：非法 cards 仍出封面')
    assert.ok(Array.isArray(bad.warnings))
  } finally {
    await rm(dataDir, { recursive: true, force: true })
  }
})
