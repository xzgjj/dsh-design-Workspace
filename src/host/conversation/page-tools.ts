/**
 * 网页工程的智能体工具（page tools）。
 *
 * 设计域对话以“模型执行”为主：模型不直接猜工程路径，也不通过 UI 按钮生成，
 * 而是在当前工程工作区里调用这三个工具。工具只认工程目录推导出的 projectId，
 * 拒绝任何不在 projects/<id> 下的 cwd，避免把文件写进别的工程。
 *
 * 失败面：所有业务错误都转成 `{ error, message }` JSON 返回，不抛给模型；
 * 文件 I/O / 版本冲突同样走这一出口，保证回合不会因为一次写失败而中断。
 */

import { basename, resolve } from 'node:path'

import { projectDirectory } from '../repository/project-repo.js'
import { DesDesignError } from '../errors.js'
import type { StationService } from '../services/stations.js'

/** 只暴露注册口，避免依赖 vendor 的完整工具类型。 */
interface PageToolContext {
  tools?: {
    register(definition: PageToolDefinition): unknown
  }
}

interface PageToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: { signal?: AbortSignal }): Promise<string>
}

/** 工具执行所需的宿主依赖。 */
export interface PageToolDeps {
  dataDir: string
  station: StationService
  /** 当前对话绑定到的工作区；必须是 `<dataDir>/projects/<id>`。 */
  projectDir: string
}

/**
 * 从工作区反推工程 id；不在工程根时返回 null。
 *
 * @param dataDir - 数据根。
 * @param projectDir - 对话绑定的绝对目录。
 */
export function projectIdOf(dataDir: string, projectDir: string): string | null {
  const dir = resolve(projectDir)
  const id = basename(dir)
  if (!/^des-[a-z0-9]+$/u.test(id)) return null
  const expected = resolve(projectDirectory(dataDir, id))
  return expected.toLowerCase() === dir.toLowerCase() ? id : null
}

function jsonOf(value: unknown): string {
  return JSON.stringify(value)
}

function errorOf(caught: unknown): string {
  if (caught instanceof DesDesignError) return jsonOf({ error: caught.code, message: caught.message })
  const message = caught instanceof Error ? caught.message : String(caught)
  return jsonOf({ error: 'INTERNAL', message })
}

function stringOf(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text === '' ? undefined : text.slice(0, max)
}

function sectionsOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const rows = value
    .filter((item): item is string => typeof item === 'string')
    .map(item => item.trim())
    .filter(item => item !== '')
    .slice(0, 12)
  return rows.length === 0 ? undefined : rows
}

function definitionOf(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
  execute: (args: Record<string, unknown>) => Promise<unknown>,
): PageToolDefinition {
  return {
    name,
    description,
    parameters,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args) {
      return await execute(args as Record<string, unknown>).then(jsonOf, errorOf)
    },
  }
}

/**
 * 把三个网页工具挂到当前 agent 作用域。
 *
 * @param agentCtx - agent setup context。
 * @param deps - 工程目录与服务。
 */
export function registerPageTools(agentCtx: PageToolContext, deps: PageToolDeps): void {
  if (agentCtx.tools === undefined || typeof agentCtx.tools.register !== 'function') return
  const id = projectIdOf(deps.dataDir, deps.projectDir)
  if (id === null) return

  const read = definitionOf(
    'web_page_read',
    '读取当前网页工程的 page.html 与 revision。改页前先调用它，拿到真实 HTML 再改；不要凭记忆覆盖。',
    { type: 'object', properties: {}, required: [], additionalProperties: false },
    async () => await deps.station.readPage(id),
  )

  const update = definitionOf(
    'web_page_update',
    '用完整 HTML 替换当前网页并升一个 revision。只用于当前工程；写入后会触发浏览器自动刷新。' +
      '先调用 web_page_read，改完再传完整 HTML；不要传文件名或 URL。',
    {
      type: 'object',
      properties: {
        html: { type: 'string', description: '完整网页 HTML，必须以 <!doctype html> 或 <html 开头' },
      },
      required: ['html'],
      additionalProperties: false,
    },
    async args => {
      const html = typeof args.html === 'string' ? args.html : ''
      if (!/^\s*(?:<!doctype\s+html|<html[\s>])/iu.test(html)) {
        return { error: 'BAD_HTML', message: 'html 必须是完整网页，以 <!doctype html> 或 <html 开头' }
      }
      return await deps.station.writePage(id, html)
    },
  )

  const generate = definitionOf(
    'web_page_generate',
    '用一句 brief 生成当前网页工程的 page.html 并升 revision。适合用户第一次说“做一个网页”；' +
      '已有页面做局部修改时先用 web_page_read + web_page_update，不要整页重生成。',
    {
      type: 'object',
      properties: {
        title: { type: 'string', description: '页面标题；省略则沿用工程标题' },
        goal: { type: 'string', description: '一句话 brief：读者看完要做什么' },
        audience: { type: 'string', description: '受众' },
        sections: { type: 'array', items: { type: 'string' }, description: '分节标题，最多 12 个' },
        styleId: { type: 'string', description: '风格 id：editorial / swiss / soft' },
      },
      required: [],
      additionalProperties: false,
    },
    async args => {
      const brief = {
        ...(stringOf(args.title, 80) === undefined ? {} : { title: stringOf(args.title, 80) }),
        ...(stringOf(args.goal, 500) === undefined ? {} : { goal: stringOf(args.goal, 500) }),
        ...(stringOf(args.audience, 200) === undefined ? {} : { audience: stringOf(args.audience, 200) }),
        ...(sectionsOf(args.sections) === undefined ? {} : { sections: sectionsOf(args.sections) }),
        ...(stringOf(args.styleId, 32) === undefined ? {} : { styleId: stringOf(args.styleId, 32) }),
      }
      const result = await deps.station.generatePage(id, brief) as { primary?: string | null }
      return {
        ...result,
        ...(typeof result.primary === 'string' ? { primary: basename(result.primary) } : {}),
      }
    },
  )

  try {
    agentCtx.tools.register(read)
    agentCtx.tools.register(update)
    agentCtx.tools.register(generate)
  } catch {
    // 可选能力：注册失败不阻断 Agent 创建；对话仍可用文件工具兜底。
  }
}
