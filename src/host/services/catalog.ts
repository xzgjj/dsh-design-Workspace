/**
 * 目录（catalog）：主题、母版、模板、技能与示例索引。
 *
 * P1 只给"随包发布"的静态清单，不读用户上传目录；上传母版在 P4 接入。
 */

import type { ExampleEntry } from '../../shared/contract.js'
import { listExamples } from './assets.js'

export interface CatalogView {
  themes: Array<{ id: string; name: string; kind: string }>
  masters: Array<{ id: string; name: string; themeId: string }>
  templates: Array<{ id: string; name: string; kind: string; aspect: string }>
  skills: Array<{ id: string; name: string; available: boolean }>
  examples: ExampleEntry[]
}

/** 返回静态目录；`available` 由状态接口的 skills 决定，这里只列名字。 */
export function readCatalog(): CatalogView {
  return {
    themes: [
      { id: 'swiss', name: '瑞士网格', kind: 'editorial' },
      { id: 'editorial', name: '杂志长文', kind: 'editorial' },
      { id: 'warm', name: '暖调生活', kind: 'social' },
      { id: 'plain', name: '极简白', kind: 'neutral' },
    ],
    masters: [
      { id: 'default', name: '默认母版', themeId: 'swiss' },
      { id: 'magazine', name: '杂志母版', themeId: 'editorial' },
    ],
    templates: [
      { id: 'tpl-review', name: '季度复盘', kind: 'ppt', aspect: '16:9' },
      { id: 'tpl-launch', name: '产品发布', kind: 'page', aspect: '16:9' },
      { id: 'tpl-cards', name: '社媒九宫格', kind: 'card', aspect: '4:5' },
    ],
    skills: [
      { id: 'ppt', name: '演示文稿', available: true },
      { id: 'page', name: '网页', available: true },
      { id: 'card', name: '图文卡片', available: true },
      { id: 'humanizer', name: '去 AI 味', available: true },
    ],
    examples: listExamples(),
  }
}
