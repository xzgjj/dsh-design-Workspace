# des-design

<!-- Hero -->
<div align="center">
  <img src="./icon.svg" alt="des-design 图标" width="72" height="72" />

  <b style="font-size: 1.15em;">一个入口，五个工位：演示文稿 / 网页 / 图文卡片 / 文字 / 画布</b><br /><br />
  <code>对话改稿</code> <code>演示文稿引擎</code> <code>网页六步</code> <code>卡片真引擎</code> <code>DrawAI 画布</code> <code>批注回传</code> <code>模型调用桥</code> <code>中英双语</code><br /><br />
  左栏一行「设计工作台」，把五种产物放进同一层外壳——<b>对话绑工程，改完即导出</b>。
</div>

## ✨ 功能一览

- **🏠 一个入口**：整页工作台（首页 / 作品库 / 五个工位），侧栏两态——主区展开，进工位自动收成 56px 图标轨，把横向空间全留给正文
- **🎞️ 演示文稿工位**：复用 `dsh-ppt@1.1.4` 引擎（43 项能力），16:9 灯箱、实时画面桥、五页签工作台；页面 / 主题 / 字体配色 / 密度 / 候选画框 / 14 项导出；后台导出队列（并发 1、可取消），旧稿可从 PPTX / Excel / Word / PDF 导入
- **🌐 网页工位**：六步成站（brief → 结构 → 风格 → 生成 → 预览 → 导出），知识层 + 渲染层两层 skill，产物是自包含单页 HTML（无脚本、无外链）；缺渲染依赖时如实标 `degraded`
- **🃏 图文卡片工位**：真引擎渲染 `cards.html`，整组替换、异步落盘；画幅 `3:4` / `1:1` / `4:5` / `9:16` / `21:9`，正文上限 120 字
- **✍️ 文字工坊**：改写 / 语气两页签，带 diff 预览，结果写回工程而不是只给一段文本
- **🎨 画布工位**：裁掉视频 / 音频 / 镜头卡的 DrawAI 画布（`dsh-drawai@0.4.9` 白名单接入），单端点保存、revision 校验、并发锁与备份
- **💬 对话控制面**：vendor 的 `dsh-rea` 宿主半挂到 `/des-design/api/rea/*`；设计域人格替换逆向人格，工具面守卫（终端 / 后台任务 / 子代理 / worktree / MCP 一律拒绝）；技能按当前工位置顶，带提问导航、停止与流式回执
- **🖼️ 作品库 / 示例 / 素材库**：内容寻址素材（`/assets/:sha`）、索引 + 迁移 + GC；素材失效可重新指向
- **🧷 网页批注**：工位内预览页可直接点选批注，编号与锚点入档后回传给对话，改稿有据可查
- **🪟 工位内浏览器**：右侧停靠列，多页签、缩放与宽度夹紧，偏好按会话持久化
- **⚙️ 设置**：五个页签（设置 / 默认偏好·外观 / 版本 / 状态检测 / 模型设置）；项目保存根与导出默认目录统一到一处
- **🔌 模型调用桥**：CLI / MCP / HTTP 三条传输共用一份内核（策略、限流、审计），写类工具需显式确认，关闭后三条路一起关
- **🧱 工程化**：契约快照、18 道 CI 门禁、136 个测试文件、复杂度 / 重复 / 未用导出基线，`verify` 专查「装进桌面后能不能被加载」
- **🌏 中英双语**：`locale/zh.json` + `locale/en.json`，客户端词表跟随宿主语言
- **⚡ 启停心跳**：1.5s 探活、连续 2 次失败才卸载，单次抖动不闪

## 🆕 最近更新

<small>v1.0.0 · 2026-12-04</small>

| 关卡 | 内容 | 状态 |
|---|---|---|
| P30 卡片真引擎 | `card-plan` / `card-render` 归一化，正文上限与画幅白名单对齐载荷校验；先渲染 → 再升版本 → 再落文件 | 已交付 |
| P29 画布保存闭环 | `canvas/drawai/save` 单端点、`status` 只读 meta + stat、新建不覆盖、并发锁与备份 | 已交付 |
| P28 网页工位对话优先 | `web_page_read` / `web_page_update` / `web_page_generate` 只作用当前工程；先读再改，不整页重生成 | 已交付 |
| P27 演示文稿融合 | 实时画面、桥、工作区风格、五页签；缺槽位降级不再整稿 throw | 已交付 |
| P26 浏览器停靠列 | 工位内右侧浏览器 + 批注闭环 + 页签去重 | 已交付 |
| P22 模型调用桥 | 一份内核三条传输，`bridge state ∈ off/armed/live/degraded/broken` | 已交付 |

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

**重启 DSH 桌面版**（host 半不热更，刷新页面不算），左栏出现「设计工作台」。

<details>
<summary><b>通道 B：npm 包（发布后可用）</b></summary>

```powershell
# 桌面版
npx -y --package @deepseek-ai/dsh dsh plugin --profile desktop add des-design@1.0.0

# 浏览器版
npx -y --package @deepseek-ai/dsh dsh plugin --profile web add des-design@1.0.0
```

挂载由包内 `cordis.patch.yml`（`package.json` 的 `dsh.bundle.patch`）自动完成，**不改 DSH 源码**。装完重启 GUI。

</details>

<details>
<summary><b>更新 / 卸载（源码通道）</b></summary>

```powershell
# 更新
cd D:\dsh\plugins\des-design
git pull
npm install
npm run build
# 重启 GUI

# 卸载：profile 的 dependencies 与 dsh.profile.bundles 各删一处，再 pnpm install
```

两处必须一起删；只删 bundles 会把 `link:` 依赖留在 profile 里，下次安装容易双挂载（页面出现两个入口）。

</details>

<details>
<summary><b>只想验证包是否可加载（不装 GUI）</b></summary>

```powershell
cd D:\dsh\plugins\des-design
npm run verify     # 包入口 / patch 行 / locale meta / 图标 / 构建产物 / API 前缀与槽位名
node lib\cli.js doctor
```

`verify` 不跑测试，只核对「装到桌面后能不能被加载」；`doctor` 检查数据目录可写性、工程数、旧数据源与引擎探测。

</details>

## 🧩 启停与验收（只改 profile 层）

停用与启用**只动 profile**，绝不动包内 `cordis.patch.yml` 的 `insert` 行——删了它，profile 的 edit 行就成了死配置，插件再也恢复不了。

```yaml
# C:\Users\<你>\.dsh\profiles\desktop\cordis.patch.yml 末尾
- id: des-design
  disabled: true
```

固定顺序，不跳步：

1. 备份 profile 目录（`desktop.bak-YYYYMMDD-HHMM`）；
2. 改 patch；
3. 跑 guard：`node D:\ai_project\scripts\dsh-profile-guard.mjs --profile desktop-verify`（CLI 拒载 `desktop` 本身，校验用副本）；
4. **重启 GUI**（不是刷新页面）。

启用后三查：

| 检查 | 判定 |
|---|---|
| 左栏图标 | 出现「设计工作台」 |
| 3 秒后 | 仍在（心跳判定为在线） |
| 状态接口 | `GET /des-design/api/status` 返回 200，`data.app === "des-design"` |

状态接口挂在 DSH 本地服务端口上（端口每次启动分配，可在开发者工具 Network 里看到同一个 origin）。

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

## ⚠️ 已知限制

- **无 Playwright**：网页 / PPT 的 PNG 长图导出走降级（只有 HTML），`degraded` 会在面板上明示
- **PDF 依赖引擎**：引擎不可用时 PDF 导出降级为 HTML，不伪造成功
- **卡片只支持整组替换**：单卡 diff 需要 revision 级补丁协议，尚未引入
- **画布保存链路是存量复杂点**：`src/canvas-drawai/save-bridge.ts`、`src/client/canvas/view.ts` 已冻结在质量基线，列为按模块下降项
- **`docs/` 不入库**：设计、契约、SPEC 与评审记录只保留在本地工作目录；仓库里看到的是代码 + 测试 + CI 配置
- **GUI 回归靠人工**：自动化只到单测 / 集成 / CI 门禁层，桌面 GUI 的视觉效果需点一遍
- **对话依赖宿主**：模型、agent 底座与文件工具来自 DSH 宿主；未配置模型时首页会提示「去设置」，不降级成假对话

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
