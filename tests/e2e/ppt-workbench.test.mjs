/**
 * P27 融合工作台端到端：真实 dsh-ppt 引擎 + 真实 HTTP 形态的帧 + 真实浏览器双击。
 *
 * 没有引擎或 Edge 时跳过（记录原因），避免在无桌面运行时的 CI 机器上硬失败。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'

import { applyProjectOps, createEngine, createProject, LiveDeckService } from '../../lib/host/index.js'

const ENGINE_ROOT = 'C:/Users/72440/.dsh/profiles/desktop/node_modules/dsh-ppt'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const DECK = {
  version: 1, schemaVersion: 1, deckId: 'e2e', revision: 1, title: '端到端校验', theme: 'swiss', language: 'zh', motion: 'fade', assets: [], history: [],
  slides: [
    { id: 's1', layout: 'cover', title: '封面标题文字', kicker: '副标题', bullets: [] },
    { id: 's2', layout: 'bullets', title: '第二页标题', bullets: ['要点一', '要点二'] },
  ],
  slideCount: 2,
}

/** 起一个真实工程，返回引擎、数据目录与帧服务。 */
async function withDeck(run) {
  const dir = await mkdtemp(join(tmpdir(), 'dsd-e2e-'))
  try {
    const engine = createEngine({ roots: [ENGINE_ROOT] })
    const probe = await engine.probe()
    if (!probe.ok) return
    const project = await createProject({ dataDir: dir, kind: 'ppt', title: '端到端校验', deck: DECK })
    const live = new LiveDeckService(dir, engine)
    await run({ dir, engine, live, id: project.meta.id })
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined)
  }
}

test('计划→引擎→帧→改字→新帧：一条链路跑通，桥内联且带稿 id', { skip: !existsSync(ENGINE_ROOT) && '本机没有 dsh-ppt 引擎' }, async () => {
  await withDeck(async ({ live, id }) => {
    const first = await live.frameHtml(id)
    assert.match(first, /data-dsd-ppt-bridge/)
    assert.match(first, /dsd-ppt/)
    assert.match(first, /data-frame="1"/)
    assert.match(first, /data-frame="2"/)
  })
})

test('改字后按 revision 重新出帧，画面里能看到新标题', { skip: !existsSync(ENGINE_ROOT) && '本机没有 dsh-ppt 引擎' }, async () => {
  await withDeck(async ({ dir, live, id }) => {
    const before = await live.frameHtml(id)
    assert.ok(before.includes('封面标题文字'))
    const result = await applyProjectOps(dir, id, 1, [{ type: 'update-slide', slideId: 's1', patch: { title: '改过的标题' } }])
    assert.equal(result.revision, 2)
    const after = await live.frameHtml(id)
    assert.ok(after.includes('改过的标题'))
    assert.ok(!after.includes('封面标题文字'))
  })
})

/** 等待 CDP 端口就绪。 */
async function cdpJson(port, path, method = 'GET') {
  const started = Date.now()
  while (Date.now() - started < 20000) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { method })
      if (response.ok) return await response.json().catch(() => null)
    } catch { /* 端口还没起 */ }
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  throw new Error('CDP 端口未就绪')
}

test('真实浏览器：哈希定位到第 2 页，双击标题回报 pick', { skip: (!existsSync(EDGE) || !existsSync(ENGINE_ROOT)) && '本机没有 Edge 或引擎' }, async () => {
  await withDeck(async ({ dir, live, id }) => {
    const html = await live.frameHtml(id)
    const file = join(dir, 'deck.html')
    await writeFile(file, html, 'utf8')
    const port = 9400 + Math.floor(Math.random() * 200)
    const child = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${join(dir, 'edge')}`, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' })
    try {
      await cdpJson(port, '/json/version')
      const url = encodeURIComponent(`file:///${file.replace(/\\/g, '/')}#slide-2`)
      const page = await cdpJson(port, `/json/new?${url}`, 'PUT')
      const ws = new WebSocket(page.webSocketDebuggerUrl)
      await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
      let seq = 0
      const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++seq
        const onMessage = event => {
          const data = JSON.parse(event.data)
          if (data.id !== id) return
          ws.removeEventListener('message', onMessage)
          if (data.error) reject(new Error(data.error.message))
          else resolve(data.result)
        }
        ws.addEventListener('message', onMessage)
        ws.send(JSON.stringify({ id, method, params }))
      })
      await send('Runtime.enable')
      await new Promise(resolve => setTimeout(resolve, 800))
      const active = await send('Runtime.evaluate', { expression: "document.querySelector('.slide.is-active')?.dataset.index || ''", returnByValue: true })
      assert.equal(active.result.value, '02')
      const target = await send('Runtime.evaluate', {
        expression: `(() => { window.__msgs = []; window.addEventListener('message', e => window.__msgs.push(e.data)); const slide = document.querySelector('.slide.is-active'); const nodes = Array.from(slide.querySelectorAll('h1,h2,h3,p,li')).filter(el => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 8 && el.textContent.trim().length > 2 }); const el = nodes[0]; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`,
        returnByValue: true,
      })
      const point = target.result.value
      const mouse = (type, clickCount, buttons) => send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', buttons, clickCount, pointerType: 'mouse' })
      await mouse('mouseMoved', 0, 0)
      await mouse('mousePressed', 1, 1); await mouse('mouseReleased', 1, 0)
      await mouse('mousePressed', 2, 1); await mouse('mouseReleased', 2, 0)
      await new Promise(resolve => setTimeout(resolve, 400))
      const messages = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__msgs || [])', returnByValue: true })
      const parsed = JSON.parse(messages.result.value)
      const pick = parsed.find(item => item.ns === 'dsd-ppt' && item.type === 'pick')
      assert.ok(pick, `没有收到 pick：${messages.result.value}`)
      assert.equal(pick.index, 2)
      assert.equal(pick.text, '第二页标题')
      ws.close()
    } finally {
      child.kill()
      await new Promise(resolve => setTimeout(resolve, 300))
    }
  })
})
