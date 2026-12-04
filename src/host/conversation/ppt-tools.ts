/**
 * 演示文稿的智能体工具（ppt tools）。
 *
 * 演示文稿工位的对话是"先问清再开稿"：模型把确认过的提纲交给 `ppt_create`，
 * 由宿主建工程（归一、落盘、算 revision），再把 `projectId` 回给客户端。
 * 客户端读到 `projectId` 就切到工作台 —— 这条链路替代了"模型说一句
 * 已经建好了"这种无法验证的承诺。
 *
 * 只登记一个工具：读改现有稿件仍走预览/工作台，不在对话里发明第二套编辑协议。
 */

import { resolve } from 'node:path'

import type { PptService } from '../services/ppt.js'
import { definitionOf, type AgentToolContext } from './tool-kit.js'

/** 工具执行所需的宿主依赖。 */
export interface PptToolDeps {
  ppt: PptService
  /** 当前对话绑定的工作区；只有 `.../workspaces/ppt` 才挂这套工具。 */
  projectDir: string
}

/**
 * 是否是演示文稿工位的工作区。
 *
 * @param dataDir - 数据根。
 * @param dir - 对话工作区绝对路径。
 */
export function isPptStationWorkspace(dataDir: string, dir: string): boolean {
  const expected = resolve(dataDir, 'workspaces', 'ppt')
  return resolve(dir).toLowerCase() === expected.toLowerCase()
}

/** 计划里的单页：只收本仓 `Deck` 认识的字段，其它原样透传给引擎校验。 */
function slidesOf(value: unknown): unknown {
  return Array.isArray(value) ? value.slice(0, 60) : value
}

/**
 * 把 `ppt_create` 挂到当前 agent 作用域。
 *
 * @param agentCtx - agent setup context。
 * @param deps - PPT 服务与工作区。
 */
export function registerPptTools(agentCtx: AgentToolContext, deps: PptToolDeps): void {
  if (agentCtx.tools === undefined || typeof agentCtx.tools.register !== 'function') return

  const create = definitionOf(
    'ppt_create',
    '按已经和用户确认过的提纲建一份演示文稿，并让界面打开工作台。' +
      '用户还在补充信息时不要调用；不要声称已经建好，以本工具返回的 projectId 为准。' +
      '建好后继续改内容请让用户在工作台里操作。',
    {
      type: 'object',
      properties: {
        title: { type: 'string', description: '稿件标题，不超过 30 字' },
        theme: { type: 'string', description: '主题 id（引擎 24 套之一）；省略用默认' },
        slides: {
          type: 'array',
          description: '页面数组，按播放顺序；每页至少要有 title',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: '本页标题（动作标题，写结论不写名词）' },
              layout: { type: 'string', description: '版式：cover / bullets / kpi / cards / comparison / timeline …' },
              kicker: { type: 'string', description: '标题上方的小标签' },
              takeaway: { type: 'string', description: '本页结论句' },
              bullets: { type: 'array', items: { type: 'string' }, description: '要点，最多 8 条' },
            },
            required: ['title'],
          },
        },
      },
      required: ['slides'],
      additionalProperties: false,
    },
    async args => {
      const slides = slidesOf(args.slides)
      if (!Array.isArray(slides) || slides.length === 0) {
        return { error: 'BAD_REQUEST', message: 'slides 至少要有 1 页' }
      }
      const created = await deps.ppt.createFromPlan({
        ...(typeof args.title === 'string' ? { title: args.title } : {}),
        ...(typeof args.theme === 'string' ? { theme: args.theme } : {}),
        plan: { slides },
      })
      return {
        projectId: created.meta.id,
        kind: 'ppt',
        title: created.meta.title,
        revision: created.meta.revision,
        slides: created.deck.slides.length,
      }
    },
  )

  try {
    agentCtx.tools.register(create)
  } catch {
    // 可选能力：注册失败不阻断 Agent 创建；对话仍可用文件工具兜底。
  }
}
