/**
 * 版式目录（与 dsh-ppt 原稿对齐）。
 *
 * 唯一的版式清单：`id` 是引擎认识的 layout，`label` 是中文名。
 * 这里不复制引擎实现，只复制「名字」——引擎新增版式时这里补一行即可；
 * 未知 id 仍原样透传，由引擎在 quality 里报错，界面不静默改写成 bullets。
 *
 * 顺序按使用频率分层：先叙事骨架，再内容结构，再图表与图谱。
 */

export interface LayoutOption {
  id: string
  label: string
  group: string
}

export const LAYOUT_GROUPS: readonly string[] = ['叙事', '内容', '数据', '图谱']

export const LAYOUT_OPTIONS: readonly LayoutOption[] = [
  { id: 'cover', label: '封面', group: '叙事' },
  { id: 'agenda', label: '汇报目录页', group: '叙事' },
  { id: 'section', label: '章节过渡页', group: '叙事' },
  { id: 'statement', label: '单句核心观点页', group: '叙事' },
  { id: 'bullets', label: '精炼要点列表页', group: '叙事' },
  { id: 'quote', label: '引言 / 金句页', group: '叙事' },
  { id: 'callout', label: '核心结论与行动清单', group: '叙事' },
  { id: 'closing', label: '结束与行动号召页', group: '叙事' },

  { id: 'cards', label: 'Bento / 支柱卡片页', group: '内容' },
  { id: 'comparison', label: '双栏 / 痛点对比页', group: '内容' },
  { id: 'process', label: '流程 / 时间轴页', group: '内容' },
  { id: 'timeline', label: '里程碑时间轴', group: '内容' },
  { id: 'mockup', label: '设备原型 / 产品界面页', group: '内容' },
  { id: 'code', label: '语法高亮代码页', group: '内容' },
  { id: 'table', label: '咨询表 / 学术三线表', group: '内容' },

  { id: 'kpi', label: '大数字指标 KPI 页', group: '数据' },
  { id: 'chart', label: '通用图表页', group: '数据' },
  { id: 'chart-split', label: '图表 + 结论分栏', group: '数据' },
  { id: 'gauge', label: 'OKR 达标仪 / 子弹图', group: '数据' },
  { id: 'dumbbell', label: '哑铃 / 前后跃迁对比图', group: '数据' },
  { id: 'waterfall', label: '瀑布图', group: '数据' },
  { id: 'sankey', label: '桑基流向图', group: '数据' },
  { id: 'marimekko', label: '不等宽市场图', group: '数据' },
  { id: 'treemap', label: '比例矩形树图', group: '数据' },

  { id: 'matrix', label: '2×2 四象限矩阵页', group: '图谱' },
  { id: 'quadrant', label: '魔力象限 / 战略气泡图', group: '图谱' },
  { id: 'swot', label: 'SWOT 十字矩阵', group: '图谱' },
  { id: 'radar', label: '多维能力雷达图', group: '图谱' },
  { id: 'heatmap', label: '矩阵热力图', group: '图谱' },
  { id: 'issue-tree', label: 'MECE 逻辑议题树', group: '图谱' },
  { id: 'value-chain', label: '波特价值链', group: '图谱' },
  { id: 'chevron', label: '价值链五边形箭头页', group: '图谱' },
  { id: 'architecture', label: '分层系统架构图', group: '图谱' },
  { id: 'isometric', label: '2.5D 等轴测架构 / 柱碑', group: '图谱' },
  { id: 'org', label: '组织架构 / 团队图谱', group: '图谱' },
  { id: 'gantt', label: '甘特图路线图页', group: '图谱' },
  { id: 'map', label: '全球 / 中国点阵地图', group: '图谱' },
  { id: 'harvey', label: '哈维球竞品矩阵', group: '图谱' },
  { id: 'tam', label: 'TAM / SAM / SOM 同心圆', group: '图谱' },
  { id: 'mermaid', label: 'Mermaid 流程图 / 时序图', group: '图谱' },
  { id: 'pricing', label: '商业报价 / 方案矩阵', group: '图谱' },
]
