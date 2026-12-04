/**
 * 版式目录（与 dsh-ppt 原稿对齐）。
 *
 * 唯一的版式清单：`id` 是引擎认识的 layout，`label` 是中文名，第三列是分组。
 * 用紧凑的三列文本声明，避免几十行同构对象把重复度门禁顶爆；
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

const SPEC = `cover|封面|叙事
agenda|汇报目录页|叙事
section|章节过渡页|叙事
statement|单句核心观点页|叙事
bullets|精炼要点列表页|叙事
quote|引言 / 金句页|叙事
callout|核心结论与行动清单|叙事
closing|结束与行动号召页|叙事
cards|Bento / 支柱卡片页|内容
comparison|双栏 / 痛点对比页|内容
process|流程 / 时间轴页|内容
timeline|里程碑时间轴|内容
mockup|设备原型 / 产品界面页|内容
code|语法高亮代码页|内容
table|咨询表 / 学术三线表|内容
kpi|大数字指标 KPI 页|数据
chart|通用图表页|数据
chart-split|图表 + 结论分栏|数据
gauge|OKR 达标仪 / 子弹图|数据
dumbbell|哑铃 / 前后跃迁对比图|数据
waterfall|瀑布图|数据
sankey|桑基流向图|数据
marimekko|不等宽市场图|数据
treemap|比例矩形树图|数据
matrix|2×2 四象限矩阵页|图谱
quadrant|魔力象限 / 战略气泡图|图谱
swot|SWOT 十字矩阵|图谱
radar|多维能力雷达图|图谱
heatmap|矩阵热力图|图谱
issue-tree|MECE 逻辑议题树|图谱
value-chain|波特价值链|图谱
chevron|价值链五边形箭头页|图谱
architecture|分层系统架构图|图谱
isometric|2.5D 等轴测架构 / 柱碑|图谱
org|组织架构 / 团队图谱|图谱
gantt|甘特图路线图页|图谱
map|全球 / 中国点阵地图|图谱
harvey|哈维球竞品矩阵|图谱
tam|TAM / SAM / SOM 同心圆|图谱
mermaid|Mermaid 流程图 / 时序图|图谱
pricing|商业报价 / 方案矩阵|图谱`

export const LAYOUT_OPTIONS: readonly LayoutOption[] = SPEC.split('\n').map(line => {
  const [id = '', label = '', group = ''] = line.split('|')
  return { id, label, group }
})
