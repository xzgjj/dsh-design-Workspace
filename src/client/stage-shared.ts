/**
 * 工位页共用的小件：类型、元素工厂、空请求与示例话术。
 *
 * 开始页（stage-start）、建工程（stage-project）与工位外壳（stage）都从这里取，
 * 避免三方各自复制一份常量后逐渐走样。
 */

import type { WorkbenchDeps } from './deps.js'
import type { NewProjectRequest } from './new-project.js'

export interface StageDeps extends WorkbenchDeps {}

/** 四个内容工位的统一标识；开始页、模板页与文件页都按它分流。 */
export type WorkKind = 'ppt' | 'page' | 'card' | 'text'

export function el(deps: StageDeps, tag: string, props?: Record<string, unknown> | null, ...children: unknown[]): unknown {
 return deps.React.createElement(tag, props ?? null, ...children)
}

export const EXAMPLES: Record<string, string[]> = {
 ppt: ['把上周的评审结论整理成 8 页复盘', '给新品做一份 12 页发布方案', '把这份季报拆成高管汇报版'],
 page: ['做一页新品落地页，瑞士网格风格', '把这段介绍做成可截图的长图', '给活动做一页报名页'],
 card: ['把这篇长文拆成 6 张卡片', '给课程做一组知识点卡片', '把数据结论做成 3 张对比卡'],
 text: ['把这段口语稿改成书面表达', '把这段话压到 300 字以内', '把公告改成更亲和的语气'],
}

/** 空白请求：模板/主题之外的字段都给中性默认，避免弹窗里出现上一份工程的残留。 */
export function blankRequest(kind: WorkKind, title: string): NewProjectRequest {
 return { kind, title, source: 'blueprint', brief: '', outline: [], themeId: '', blueprintId: '', templateId: '', styleId: '', aspect: kind === 'card' ? '3:4' : '16:9', words: 0, file: null, upload: null }
}
