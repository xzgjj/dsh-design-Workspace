/**
 * 实时稿面：把"当前 revision 的 deck"现场渲成可嵌入的 `deck.html`。
 *
 * 和 `previewHtml()` 的区别：预览只认最近一次导出，编辑后的新稿在导出前没有画面；
 * 工作台的灯箱、精修、演练都要"改完就能看见"，所以这里按 revision 现场构建并缓存。
 * 构建落在 `<projectDir>/renders/r<revision>/`，同一版本重复打开不再跑引擎。
 */

import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Deck, Project } from '../../shared/contract.js'
import { injectFrameBridge } from '../../shared/ppt-frame.js'
import { BRIDGE_JS } from './ppt-bridge-script.js'
import { DesDesignError } from '../errors.js'
import { projectDirectory, readProject } from '../repository/project-repo.js'
import type { EngineAdapter } from '../adapters/engine.js'

interface CachedFrame {
  revision: number
  html: string
}

const CACHE_LIMIT = 4

export class LiveDeckService {
  private readonly cache = new Map<string, CachedFrame>()
  /** 同版本并发请求共用一次构建，避免一次打开触发 N 次引擎。 */
  private readonly inflight = new Map<string, Promise<CachedFrame>>()

  constructor(
    private readonly dataDir: string,
    private readonly engine: EngineAdapter,
  ) {}

  /**
   * 取当前版本的可嵌入 HTML（已注入桥）。
   *
   * @param id - 工程 id。
   * @throws DesDesignError `PROJECT_NOT_FOUND` 工程不存在；`BAD_REQUEST` 不是演示文稿；`RENDER_FAILED` 引擎出不了画面。
   */
  async frameHtml(id: string): Promise<string> {
    const project = await this.projectOf(id)
    if (project.meta.kind !== 'ppt') throw new DesDesignError('BAD_REQUEST', '只有演示文稿有画面')
    const key = `${id}:${project.meta.revision}`
    const cached = this.cache.get(key)
    if (cached !== undefined) return cached.html
    const pending = this.inflight.get(key)
    if (pending !== undefined) return (await pending).html
    const job = this.build(id, project.meta.revision, project.deck as Deck).finally(() => {
      this.inflight.delete(key)
    })
    this.inflight.set(key, job)
    return (await job).html
  }

  /** 仓储抛的是裸错误，这里统一翻成对外错误码，路由层不猜。 */
  private async projectOf(id: string): Promise<Project> {
    try {
      return (await readProject(this.dataDir, id, 'full')) as Project
    } catch (error) {
      if (error instanceof DesDesignError) throw error
      const message = error instanceof Error ? error.message : String(error)
      if (message.startsWith('PROJECT_NOT_FOUND')) throw new DesDesignError('PROJECT_NOT_FOUND', '工程不存在或已删除')
      if (message.startsWith('BAD_REQUEST')) throw new DesDesignError('BAD_REQUEST', '工程 id 不合法')
      throw error
    }
  }

  /** 构建当前版本并注入桥；失败统一转 `RENDER_FAILED`。 */
  private async build(id: string, revision: number, deck: Deck): Promise<CachedFrame> {
    const outputDir = join(projectDirectory(this.dataDir, id), 'renders', `r${revision}`)
    await mkdir(outputDir, { recursive: true })
    try {
      const result = await this.engine.build({ outputDir, deck })
      if (!result.ok || result.files.html === '') throw new DesDesignError('RENDER_FAILED', '引擎未生成可嵌入的画面')
      const raw = await readFile(result.files.html, 'utf8')
      const entry: CachedFrame = { revision, html: injectFrameBridge(raw, { deckId: id, js: BRIDGE_JS }) }
      this.cache.set(`${id}:${revision}`, entry)
      if (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value as string)
      return entry
    } catch (error) {
      if (error instanceof DesDesignError) throw error
      throw new DesDesignError('RENDER_FAILED', error instanceof Error ? error.message : String(error))
    }
  }
}
