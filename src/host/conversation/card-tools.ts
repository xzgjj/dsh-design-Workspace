/**
 * 卡片工位的智能体工具（card tools，P22 真引擎入口）。
 *
 * 与网页工具同构：模型只认当前工程，读 → 改 → 引擎真渲染（`exports/cards.html`）。
 * 版式与主题沿用 `dsh-guizang-design` 的图文卡片方法论：
 * 画幅 3:4 / 4:5 / 1:1 / 21:9 / 9:16；版式 cover / point / comparison / checklist / quote / end。
 *
 * 失败面：业务错误与版本冲突都转成 `{error, message}` JSON，不抛给模型。
 */

import { CARD_LAYOUTS, CARD_PRESETS, CARD_THEMES } from '../../shared/card-plan.js'
import { projectIdOf } from './page-tools.js'
import type { StationService } from '../services/stations.js'
import { definitionOf, type AgentToolContext } from './tool-kit.js'

/** 卡片工具依赖：与网页工具共用同一份工程解析。 */
export interface CardToolDeps {
  dataDir: string
  station: StationService
  projectDir: string
}

const LAYOUT_IDS = CARD_LAYOUTS.map(item => item.id)
const THEME_IDS = Object.keys(CARD_THEMES)
const ASPECT_IDS = Object.keys(CARD_PRESETS)

const CARD_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string', description: '稳定 id；省略时按序号生成' },
    layout: { type: 'string', enum: LAYOUT_IDS, description: '版式：cover / point / comparison / checklist / quote / end' },
    title: { type: 'string', description: '标题，建议 ≤ 20 个汉字' },
    body: { type: 'string', description: '正文；观点用换行分条，对比用「左｜右」，清单一行一条' },
    image: { type: 'string', description: '可选图片 URL / data URI，作背景证据层' },
    footnote: { type: 'string', description: '可选页脚，≤ 40 字' },
  },
  required: ['layout', 'title'],
  additionalProperties: false,
}

/** 参数说明里带全设计词表：模型不必先读文档就知道有哪些版式与主题。 */
const DESCRIBE = `版式：${CARD_LAYOUTS.map(item => `${item.id}(${item.use})`).join('；')}。` +
  `主题：${THEME_IDS.join(' / ')}。画幅：${ASPECT_IDS.join(' / ')}。`

/**
 * 把两个卡片工具挂到当前 agent 作用域。
 *
 * @param agentCtx - agent setup context。
 * @param deps - 工程目录与工位服务。
 */
export function registerCardTools(agentCtx: AgentToolContext, deps: CardToolDeps): void {
  if (agentCtx.tools === undefined || typeof agentCtx.tools.register !== 'function') return
  const id = projectIdOf(deps.dataDir, deps.projectDir)
  if (id === null) return

  const read = definitionOf(
    'card_group_read',
    '读取当前卡片工程的卡片组与 revision。改卡前先调用。' + DESCRIBE,
    { type: 'object', properties: {}, required: [], additionalProperties: false },
    async () => await deps.station.readCards(id),
  )

  const update = definitionOf(
    'card_group_update',
    '整组替换当前卡片工程的卡片，并立即用真引擎渲染 exports/cards.html（升一个 revision）。' +
      '先 card_group_read，再提交完整卡片组；越界字段会被截断并在 warnings 里说明。' + DESCRIBE,
    {
      type: 'object',
      properties: {
        title: { type: 'string', description: '卡片组标题（封面缺省文案）' },
        aspect: { type: 'string', enum: ASPECT_IDS, description: '画幅；省略沿用当前组' },
        theme: { type: 'string', enum: THEME_IDS, description: '主题；省略沿用当前组' },
        cards: { type: 'array', items: CARD_ITEM_SCHEMA, description: '有序卡片，1~12 张，第一张应为 cover' },
      },
      required: ['cards'],
      additionalProperties: false,
    },
    async args => {
      const current = await deps.station.readCards(id)
      const body = {
        title: typeof args.title === 'string' ? args.title : current.set.cards[0]?.title ?? '',
        aspect: typeof args.aspect === 'string' ? args.aspect : current.set.aspect,
        theme: typeof args.theme === 'string' ? args.theme : current.set.theme ?? 'ink-classic',
        cards: args.cards,
      }
      const result = await deps.station.writeCards(id, body)
      return { ...result, primary: 'exports/cards.html' }
    },
  )

  try {
    agentCtx.tools.register(read)
    agentCtx.tools.register(update)
  } catch {
    // 可选能力：注册失败不阻断 Agent 创建；卡片仍可用工位编辑器手工改。
  }
}
