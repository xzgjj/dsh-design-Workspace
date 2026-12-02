# des-design

`D:\dsh\plugins\des-design` 是 **设计工作台** 的插件工作区：把 `dsh-ppt` 与 `dsh-guizang-design` 两个插件的长处合成一个工作台（PPT / 网页 / 图文卡片 / 文字），并补上它们各自的短板。

代码已开工，按 `docs/PLAN.md` 的 P0–P5 推进；P0–P5 已在本地完成并统一交付，进度与偏差见 `docs/REVIEW-P2.md` 至 `docs/REVIEW-P5.md`。

## 文档

| 文件 | 用途 |
|---|---|
| [docs/WORKBENCH-SHELL.md](docs/WORKBENCH-SHELL.md) | **外壳与对话控制面**：三级容器、左坞两态、工位四列像素账、对话阶段机/Op 预览/冲突合流、复用 `dsh-rea` 的模型与持久化、网页六步与六个二级页、首页线框与四态 |
| [docs/REUSE-MAP.md](docs/REUSE-MAP.md) | **复用地图**：10 个功能 / 9 条端到端流程 / 代码资产（直接复用·参考重写·不碰）/ 页面设计来源 / 许可证边界 |
| [docs/REUSE-INTERFACES.md](docs/REUSE-INTERFACES.md) | **复用接口清单**：三层接口（引擎函数·数据契约·技能正文）、解析与版本守卫、明确不复用的私有接口、探针实测结果 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | **架构设计 v2**：四层结构、生命周期、对话 Agent（`ctx.agents` + `tools.restrict` + `skills.get`）、四个工位运行时、存储与安全、阶段与 ADR |
| [docs/PAGE-LAYOUT.md](docs/PAGE-LAYOUT.md) | **页面布局 v2**：左上角入口、首页/作品/示例/助手、四工位线框与像素账、状态规范、组件清单、逐屏验收 |
| [docs/PPT-WORKBENCH.md](docs/PPT-WORKBENCH.md) | **PPT 工位全清单**：两个一级视图、两套顶栏、五个页签逐项功能、检查器五面板、6 类对话框、14 项导出、状态位、UI→operation 映射、现状诊断与改造对照 |
| [docs/DESIGN-v1.md](docs/DESIGN-v1.md) | **总设计**：定位、复用/改造矩阵、信息架构、页面布局（含像素账）、五个核心机制、DSH 契约 |
| [docs/INTERACTION.md](docs/INTERACTION.md) | **交互设计**：20 条行为路径（触发→步骤→状态→反馈→异常）、状态机、反馈规范、键盘、性能预算 |
| [docs/ANIMATION-CONTINUITY.md](docs/ANIMATION-CONTINUITY.md) | **界面连续性动画**：方法提炼、现状盘点、10 项诊断清单、桌面时长 token、FLIP 落点与验收清单 |
| [docs/COLOR.md](docs/COLOR.md) | **配色规范**：淡暖白三级底色、四级文字灰与实测对比度、禁用项、五套强调色推荐 |
| [docs/ANIMATION-STUDY.md](docs/ANIMATION-STUDY.md) | **动画研读记录**：四处参考文件的逐行借鉴、方法提炼、P1 落地清单与验收 |
| [docs/REVIEW-P2.md](docs/REVIEW-P2.md) | **P2 三轮评审记录**：契约/边界/视觉 C1–C12 结果、已知偏差与一致性核对 |
| [docs/REVIEW-P3.md](docs/REVIEW-P3.md) | **P3 三轮评审**：引擎/候选/导出/降级/质量闸门 |
| [docs/REVIEW-P4.md](docs/REVIEW-P4.md) | **P4 三轮评审**：三工位载荷/检查/导出/文字 diff |
| [docs/REVIEW-P5.md](docs/REVIEW-P5.md) | **P5 三轮评审**：恢复/metrics/i18n/CLI/验收 |
| [docs/ACCEPTANCE-v1.md](docs/ACCEPTANCE-v1.md) | **v1.0 总验收**：G1–G8 证据与已知偏差 |
| [docs/API-DATA.md](docs/API-DATA.md) | **接口与数据**：路由表、DTO、Op 白名单、错误码、SSE、数据流、存储/“数据库”设计、安全 |
| [docs/PLAN-RISK.md](docs/PLAN-RISK.md) | **落地**：6 个待定决策、4 个技术探针、P0–P5 排期、验收矩阵、最坏情况、风险矩阵、可行性复核 |
| [docs/SOURCE-AUDIT.md](docs/SOURCE-AUDIT.md) | **源码审计**：两个插件的模块/工具/接口/数据/页面事实与交叉差异 |
| [docs/PLUGIN-INTEGRATION.md](docs/PLUGIN-INTEGRATION.md) | **对接方法论**：DSH 如何发现、加载、激活插件；契约与验收（通用，不限本插件） |
| [docs/CAPABILITY-MATRIX.md](docs/CAPABILITY-MATRIX.md) | 宿主能力边界：能做什么、不能做什么、三种插件形态 |
| [docs/NEXT-PLUGIN-BRIEF.md](docs/NEXT-PLUGIN-BRIEF.md) | 需求对齐模板（本次需求已按它落成 DESIGN-v1） |
| [AGENTS.md](AGENTS.md) | 给 agent 的硬约束（红线、命名、分层、测试、提交） |

## 读文档的顺序

1. 先看 `ARCHITECTURE.md` §0–§5：一张总图、四层职责、对话 Agent 怎么接。
2. 再看 `PAGE-LAYOUT.md` §1–§7：入口在左上角哪一行、首页与工位骨架的像素账。
3. 然后 `REUSE-INTERFACES.md` §2–§4：引擎/数据/技能三条接口的边界与失败处理。
4. 接着 `WORKBENCH-SHELL.md` §2–§4：对话阶段机、Op 预览、网页六步的细节来源。
5. 再看 `PPT-WORKBENCH.md` §1–§7：PPT 工位的"现状说明书"，也是改造对照表。
6. 最后 `INTERACTION.md` 的 P2/P6/P7/P8 与 `PLAN-RISK.md` §2 探针表。

## 参考资料

- `assert/`：四张界面截图（dsh-ppt 列表/编辑、歸藏概览、歸藏在对话里的用法），见 [assert/README.md](assert/README.md)。

## 当前状态

- 包名：`des-design`（目录名 = 包名 = 模块 id = patch 行 id）
- 功能：P0/P1 已并入 `main`；P2 对话壳在 `stage-2`；P3 PPT 工位、P4 三工位、P5 硬化与首发已在本地完成并统一交付，`npm run ci` 与 `npm run ci:gate` 全绿
- 未实现/偏差：P2 的 `@` 目录选择器、拖拽浮层、1.2s 回执；P3 的打开旧稿入口、异步导出队列；P4 的 Playwright PNG、作品登记接 UI；P5 的停用时序因本插件无 jobs/agents 队列按“不适用”记录（见 `docs/REVIEW-P2.md`、`REVIEW-P3.md`、`REVIEW-P4.md`、`REVIEW-P5.md`）
- 首版范围（已定）：**首页 + PPT / 网页 / 卡片 / 文字四个工位 + 作品库 + 官方示例 + 模型助手 + 对话控制面**
- 方向修正：**复用为主的重构，不是只换外壳**；对话只接宿主 `llm` 服务，不走 `ctx.agents`
- 参考实现：`D:\dsh\plugins\dsh-rea`（Host 路由、双 slot 工作台、对话 SSE、信任栅栏、启停心跳；只读参考）
- 审计对象：`dsh-ppt@1.1.4`（MIT）、`dsh-guizang-design@0.1.4`（AGPL-3.0）
- DSH 源码参考：`D:\dsh\deepseek-harness`（只读；可能落后于安装版 `app.asar`，槽位名以实机为准）

## 下一步

1. 在 `stage-3` 实现 PPT 工位（引擎适配、灯箱、Op 应用/撤销、导出）。
2. P4 三工位、P5 硬化与首发。
3. 每阶段结束更新 `docs/REVIEW-P*.md`、`docs/PLAN.md` 进度表与 `docs/testing.md`；push 前需用户同意。
