/**
 * ppt01 的运维子命令（P27-7）：frames / check / themes ls / themes add / themes rm。
 *
 * 只读写 `dataDir`，不改全局状态；成功打 JSON 到 stdout，失败写 stderr 并返回非 0。
 * 与 HTTP 路由一一对应，便于在没有桌面时用命令行核对同一件事。
 */

import { reviewDeck } from '../shared/ppt-review.js'
import { createEngine } from '../host/adapters/engine.js'
import { readProject } from '../host/repository/project-repo.js'
import { LiveDeckService } from '../host/services/live-deck.js'
import { ThemeStore } from '../host/services/theme-store.js'
import type { Project } from '../shared/contract.js'

const USAGE = [
  'des-design ppt01 <sub> [args]',
  '',
  '子命令：',
  '  frames <projectId>                       画面 HTML 的字节数与桥是否内联',
  '  check <projectId>                        按稿跑一遍视觉检查，输出问题清单',
  '  themes ls                                列出工作区自定义风格',
  '  themes add --name <名> [--accent #RRGGBB] [--bg #RRGGBB] [--fg #RRGGBB]',
  '  themes rm <themeId>                      删除一套自定义风格',
  '',
  '公共参数：--data-dir <路径>   指定数据目录（缺省 $DSH_HOME/des-design）',
].join('\n')

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2)) // ci-allow: CLI 输出边界
}

/** 取 `--key value`；缺值时返回空串，让调用方给出自己的必填提示。 */
function flag(argv: string[], name: string): string {
  const at = argv.indexOf(`--${name}`)
  return at === -1 ? '' : argv[at + 1] ?? ''
}

/** 位置参数：跳过所有 `--x v` 对。 */
function positional(argv: string[]): string[] {
  const out: string[] = []
  for (let at = 0; at < argv.length; at += 1) {
    const token = argv[at] ?? ''
    if (token.startsWith('--')) { at += 1; continue }
    out.push(token)
  }
  return out
}

async function frames(dataDir: string, id: string): Promise<number> {
  if (id === '') {
    console.error('[des-design] frames 需要 <projectId>') // ci-allow: CLI 错误输出
    return 2
  }
  const engine = createEngine()
  const probe = await engine.probe()
  if (!probe.ok) {
    console.error(`[des-design] 引擎未接通：${probe.reason ?? '未知原因'}`) // ci-allow: CLI 错误输出
    return 1
  }
  const live = new LiveDeckService(dataDir, engine)
  const html = await live.frameHtml(id)
  print({
    ok: true,
    projectId: id,
    bytes: Buffer.byteLength(html, 'utf8'),
    hasBridge: html.includes('dsd-ppt'),
    hasSlides: html.includes('slide-frame'),
  })
  return 0
}

async function check(dataDir: string, id: string): Promise<number> {
  if (id === '') {
    console.error('[des-design] check 需要 <projectId>') // ci-allow: CLI 错误输出
    return 2
  }
  const project = (await readProject(dataDir, id, 'full')) as Project
  const result = reviewDeck(project.deck)
  print({ ok: result.ok, projectId: id, revision: project.meta.revision, summary: result.summary, counts: result.counts, issues: result.issues })
  return result.ok ? 0 : 1
}

async function themesLs(dataDir: string): Promise<number> {
  const items = await new ThemeStore(dataDir).list()
  print({ total: items.length, items })
  return 0
}

async function themesAdd(dataDir: string, argv: string[]): Promise<number> {
  const name = flag(argv, 'name').trim()
  if (name === '') {
    console.error('[des-design] themes add 需要 --name') // ci-allow: CLI 错误输出
    return 2
  }
  // ThemeStore 要求字段齐全（缺一即拒），CLI 给中性默认，用户只想换主色时不必写全套。
  const draft: Record<string, string> = {
    name,
    accent: '#2F5BFF',
    bg: '#FFFFFF',
    fg: '#1C1917',
    headingFont: 'system-ui, sans-serif',
    bodyFont: 'system-ui, sans-serif',
  }
  for (const key of ['accent', 'bg', 'fg', 'headingFont', 'bodyFont']) {
    const value = flag(argv, key)
    if (value !== '') draft[key] = value
  }
  const created = await new ThemeStore(dataDir).create(draft)
  print(created)
  return 0
}

async function themesRm(dataDir: string, id: string): Promise<number> {
  if (id === '') {
    console.error('[des-design] themes rm 需要 <themeId>') // ci-allow: CLI 错误输出
    return 2
  }
  const result = await new ThemeStore(dataDir).remove(id)
  print(result)
  return result.deleted ? 0 : 1
}

/**
 * ppt01 入口。
 *
 * @param argv - `ppt01` 之后的参数。
 * @param fallbackDataDir - 没给 `--data-dir` 时用的数据目录。
 */
export async function runPpt01(argv: string[], fallbackDataDir: string): Promise<number> {
  const dataDir = flag(argv, 'data-dir') || fallbackDataDir
  const [sub, ...rest] = argv
  if (sub === undefined || sub === '--help' || sub === 'help') {
    console.log(USAGE) // ci-allow: CLI 帮助输出
    return 0
  }
  try {
    if (sub === 'frames') return await frames(dataDir, positional(rest)[0] ?? '')
    if (sub === 'check') return await check(dataDir, positional(rest)[0] ?? '')
    if (sub === 'themes') {
      const action = rest[0] ?? 'ls'
      const tail = rest.slice(1)
      if (action === 'ls') return await themesLs(dataDir)
      if (action === 'add') return await themesAdd(dataDir, tail)
      if (action === 'rm') return await themesRm(dataDir, positional(tail)[0] ?? '')
      console.error(`[des-design] 未知 themes 子命令：${action}；可用 ls / add / rm`) // ci-allow: CLI 错误输出
      return 2
    }
    console.error(`[des-design] 未知 ppt01 子命令：${sub}；用 ppt01 help 查看`) // ci-allow: CLI 错误输出
    return 2
  } catch (error: unknown) {
    console.error(`[des-design] ${error instanceof Error ? error.message : String(error)}`) // ci-allow: CLI 顶层错误边界
    return 1
  }
}


