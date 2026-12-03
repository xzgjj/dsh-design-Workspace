/**
 * skill 探测视图：设置页"设计"分栏与网页适配器共用同一份形状。
 *
 * 两层技能的分法固定：`knowledge` 负责编排与审美，`render` 负责真出产物。
 */

export type SkillLayer = 'knowledge' | 'render'

export interface SkillView {
 name: string
 layer: SkillLayer
 label: string
 purpose: string
 /** 运行时探测结果；false 时界面标灰并给出替代路径。 */
 detected: boolean
}
