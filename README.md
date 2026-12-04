# des-design

<!-- Hero -->
<div align="center">
  <img src="./icon.svg" alt="des-design 图标" width="72" height="72" />

  <b style="font-size: 1.15em;">一个入口，五个工位：演示文稿 / 网页 / 图文卡片 / 文字 / 画布</b><br /><br />
  <code>对话改稿</code> <code>演示文稿引擎</code> <code>网页六步</code> <code>卡片真引擎</code> <code>DrawAI 画布</code> <code>批注回传</code> <code>模型调用桥</code> <code>中英双语</code><br /><br />
  「设计工作台」，兼顾 网页设计 ppt 画布 卡片等常用设计—<b>对话绑工程，改完即导出</b>。
</div>

## ✨ 功能一览

希望打通分散在不同插件和skill里的设计的功能和打通好的思路与的设计流程整合到工作台减少返工，把优点发挥出来
- **🏠 入口**：整页工作台（首页 / 作品库 / 五个工位），侧栏两态——主区展开，进工位自动收成 56px 图标轨，把横向空间全留给正文
- **🎞️ 演示文稿**：复用 `dsh-ppt@1.1.4` 引擎（43 项能力），16:9 灯箱、实时画面桥、五页签工作台；页面 / 主题 / 字体配色 / 密度 / 候选画框 / 14 项导出；后台导出队列（并发 1、可取消），旧稿可从 PPTX / Excel / Word / PDF 导入
- **🌐 网页**：六步成站（brief → 结构 → 风格 → 生成 → 预览 → 导出），知识层 + 渲染层两层 skill，产物是自包含单页 HTML（无脚本、无外链）；缺渲染依赖时如实标 `degraded`
- **🃏 图文卡片**：真引擎渲染 `cards.html`，整组替换、异步落盘；画幅 `3:4` / `1:1` / `4:5` / `9:16` / `21:9`，正文上限 120 字
- **✍️ 文字**：改写 / 语气两页签，带 diff 预览，结果写回工程而不是只给一段文本
- **🎨 画布**：裁掉视频 / 音频 / 镜头卡的 DrawAI 画布（`dsh-drawai@0.4.9` 白名单接入），单端点保存、revision 校验、并发锁与备份
- **💬 对话控制面**：vendor 的 `dsh-rea` 宿主半挂到 `/des-design/api/rea/*`；设计域人格替换逆向人格，工具面守卫（终端 / 后台任务 / 子代理 / worktree / MCP 一律拒绝）；技能按当前工位置顶，带提问导航、停止与流式回执
- **🖼️ 作品库 / 示例 / 素材库**：内容寻址素材（`/assets/:sha`）、索引 + 迁移 + GC；素材失效可重新指向
- **🧷 网页批注**：工位内预览页可直接点选批注，编号与锚点入档后回传给对话，改稿有据可查
- **🪟 内浏览器**：右侧停靠列，多页签、缩放与宽度夹紧，偏好按会话持久化
- **⚙️ 设置**：五个页签（设置 / 默认偏好·外观 / 版本 / 状态检测 / 模型设置）；项目保存根与导出默认目录统一到一处
- **🔌 模型调用桥**：CLI / MCP / HTTP 三条传输共用一份内核（策略、限流、审计），写类工具需显式确认，关闭后三条路一起关



## 🚀 安装

**前置**：已装好 DSH（桌面版或 `dsh web` 能正常运行），Node.js ≥ 20、npm ≥ 10。桌面版自带 pnpm 运行时要用于 profile 安装。

**当前状态**：截至 2026-12-04，包名 `des-design` 尚未发布到 npm，仓库以**源码挂载**为默认通道；npm 通道在首次 `npm publish` 之后即可用，步骤见下方「📦 npm 发布」。

### 通道 A：本机源码挂载（当前默认）

```powershell
git clone https://github.com/xzgjj/dsh-design-Workspace.git D:\dsh\plugins\des-design
cd D:\dsh\plugins\des-design
npm install
npm run build
```

然后在 profile 里挂两处（**缺一处就是空面板**）：

```jsonc
// C:\Users\<你>\.dsh\profiles\desktop\package.json
{
  "dependencies": { "des-design": "link:D:/dsh/plugins/des-design" },
  "dsh": { "profile": { "bundles": ["...", "des-design"] } }
}
```

```powershell
cd C:\Users\<你>\.dsh\profiles\desktop
pnpm install
```



## 🗂️ 数据目录与配置

默认数据根 `%DSH_HOME%\des-design`（Windows 通常是 `C:\Users\<你>\.dsh\des-design`）。优先级：命令行 `dataDir` > profile `config.dataDir` > `$DSH_HOME/des-design`。

```text
<dataDir>/
  projects/<projectId>/          # 工程；exports/page.html、cards.html 等产物
  annotations/                   # 网页批注（单页上限 200 条）
  workspaces/<kind>/             # 工位专属工作区
  canvas-files/                  # DrawAI 画布文档与 .meta.json
  imports/                       # 拖放文件落地
  conversations/                 # 对话线程与草稿
  bridge/                        # 桥的调用日志与会话心跳
  trace/                         # 内部追踪（只读）
  index.json  library.json  settings.json  state.json  canvas-root.json
```

## ⌨️ 快捷键

| 操作 | 按键 |
|---|---|
| 搜索作品 | `Ctrl/Cmd + K`（自动切到作品库并聚焦搜索框） |
| 新建（进演示文稿工位） | `Ctrl/Cmd + N` |
| 切工位 | `Ctrl/Cmd + 1`–`4`（演示文稿 / 网页 / 卡片 / 文字） |
| 清空搜索 | `Esc` |

## 🛠️ 开发与构建

```powershell
npm install        # esbuild + typescript + 类型包
npm run typecheck  # tsc --noEmit
npm run build      # 两趟 esbuild：host/node ESM + client/IIFE，另出可单测的纯逻辑产物
npm test           # node --test：tests/unit + tests/integration
npm run verify     # 交付自检（包入口、patch、locale、图标、产物）
npm run ci:fast    # typecheck → build → unit → 契约/vendor/lint/registry/policy 门禁
npm run ci         # 总闸门：typecheck → build → test → ci:fast → verify
npm run ci:gate    # 18 道全量门禁（含复杂度 / 重复 / 未用导出 / scope / SPEC 对齐）
npm run ci:install-hooks   # 装 .githooks（pre-commit / pre-push 都跑 run-all）
```

**构建产物**：`lib/host/index.js`（Host 半，Node ESM）、`lib/client.js`（浏览器 IIFE，只调用一次 `window.__ModuleLoader__`）、`lib/cli.js`、`lib/bridge.js`（MCP 客户端 spawn 的独立入口）、`lib/canvas.js|css`（画布引擎）、以及一批给 Node 单测用的纯逻辑包（`lib/conversation-sse.js`、`lib/browser-model.js` 等）。

**架构**：单 npm 包、Host / Client 双半结构。

```text
src/shared    纯函数与契约（DTO、错误码、Op 校验、plan 与渲染）
src/host      Host 半：信任栅栏、路由、服务、仓储、存储、桥、追踪
src/client    Client 半：入口注册 + React 界面（React 由宿主注入）
src/cli       运维 CLI
src/vendor    rea / drawai 白名单接入（MANIFEST 记上游版本与哈希）
tests         unit / integration / e2e + registry.md 登记
```

- 入口链路固定：`sidebar.panellist` 一行与同名 `main` 面板**必须同 id**；bundle 顶层只允许一次 `__ModuleLoader__.load()`，其余副作用全在 factory 与 `apply` 里；
- 路由前缀唯一：`/des-design/api/*`，对外契约只写在 `docs/CONTRACT.md`，`check-contract` 用快照守漂移；
- 上游客制：vendor 只做载体适配，不改内部逻辑，`vendor-integrity` 校验哈希。

**CI**：GitHub Actions 跑 `contract / quality / unit(20,22) / integration / e2e / sanitizers / verify / scope`，最后 `ci-result` 汇总；本地与 CI 用同一批脚本（`scripts/ci/run-all.mjs`），不做自动重试。

## 📦 npm 发布（维护者）

```powershell
# 1. 发布前必须去掉护栏（当前 package.json 是 "private": true）
# 2. 版本与契约分开改：包版本 / CONTRACT_VERSION / ADAPTER_VERSION 各自独立
npm version minor          # 打 git tag
npm run ci                 # 全绿才发
npm publish --access public

# 3. 验证
npm view des-design version
npx -y --package @deepseek-ai/dsh dsh plugin --profile desktop add des-design@<版本>
```

- 发布内容由 `files` 决定：`lib`、`locale`、`cordis.patch.yml`、`icon.svg`、`docs`。`docs/` 在本仓库被 `.gitignore` 忽略，从干净克隆发布时不会带上；需要随包发文档时先确认 `docs/` 在打包现场存在。
- 版本递增规则：任何不兼容的字段或语义变更，必须递增 `CONTRACT_VERSION` 并同改 `docs/CONTRACT.md`；只是新增向后兼容路由则只升包版本。

## 🔐 安全

- **信任栅栏**：每个请求先过 `request-trust.ts`——loopback Host + 同源 Origin，明确拒绝 `cross-site` 与 `Origin: null`；DSH 的 web server 没有鉴权，栅栏是唯一入口防线
- **路径边界**：工程、素材、导入、预览一律限制在数据根与会话 cwd 内；越界给 `TARGET_NOT_FOUND`，不返回目录内容
- **写入**：原子写 + 锁 + 恢复；revision 落后给 `REVISION_CONFLICT` 而不是覆盖
- **预览隔离**：网页与浏览器内容走沙箱 iframe / 带 CSP 的直出路由，外链默认在停靠列打开
- **密钥**：生图 `apiKey` 只以 `hasKey` 出现在视图里，永不回明文；空串表示不改，`clearKey` 才删
- **桥**：策略白名单 + 写类显式确认 + 限流 + 按天日志（8 MiB 上限修剪）；关掉总开关后 CLI 与 MCP 一起失效，不存在绕闸



## 🖥️ 平台支持

Windows 为主验证平台（桌面版实机 + 全量门禁）；Linux / macOS 由 GitHub Actions 的 Node 20 / 22 矩阵覆盖单元、集成与 e2e。路径处理按盘符与 `path.win32` 差异做过分叉，跨平台使用请在目标系统先跑一次 `npm run verify` 与 `node lib/cli.js doctor`。

## 📚 文档（本机 `docs/`，不入库）

| 文件 | 用途 |
|---|---|
| `docs/CONTRACT.md` | 对外契约：路由表、DTO、错误码、SSE、导出地点 |
| `docs/CLI.md` | CLI 命令、参数、退出码、profile 与配置加载 |
| `docs/DESIGN-v1.md` / `docs/设计-工作台与工位.md` | 定位、复用矩阵、信息架构与页面布局 |
| `docs/SPEC-*.md` | 逐阶段 SPEC（P0–P30），验收项与 `spec-alignment` 对齐 |
| `docs/testing.md` | 测试矩阵与质量基线口径 |
| `docs/评审-P*.md` | 三轮独立 review 记录（发现 / 判定 / 处置） |
| `AGENTS.md` | 给 agent 的硬约束（红线、命名、分层、测试、提交） |

## 🔗 相关插件

- **dsh-ppt**：演示文稿引擎（本插件复用其 `createEngine` 与样式目录，MIT）
- **dsh-drawai**：画布引擎（白名单裁剪后接入，MIT）
- **dsh-rea**：对话控制面（vendor 挂载，只做载体适配）
- **dsh-better-sidebar**：双工作台侧栏，本仓库的 README 结构与侧栏交互参考来源
