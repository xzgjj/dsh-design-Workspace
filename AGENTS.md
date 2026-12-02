# AGENTS.md — des-design 工作约束

本文件对本目录下所有 agent / 维护者生效。冲突时，优先级：本文件红线 > `docs/PLUGIN-INTEGRATION.md` > 其它文档 > 代码习惯。

## 1. 红线（违反即回滚，不接受“下次注意”）

1. **受保护区只改一次、改前备份**：`C:\Users\72440\.dsh\profiles\desktop` 下的 `package.json`、`cordis.patch.yml` 属用户桌面运行态；改动前整目录备份，改后跑 profile guard，失败先判断基线再继续。
2. **不动别人的插件**：`dsh-media-desk`、`dsh-design-workbench`、`dsh-design-workspace`、`dsh-drawai`、`dsh-turn-ding`、`dsh-better-sidebar` 等只读参考，不改源码、不改配置、不升级版本。
3. **不弱化安全边界**：自建 `/xxx/api/*` 必须自带浏览器信任栅栏（loopback Host + 同源 Origin + 拒绝 `cross-site` / `Origin: null`）；目标路径拒绝 UNC 与设备路径；子进程用最小环境；超时与取消必须杀进程树。这些已有实现与测试，不得删改。
4. **不吞错**：底层抛统一错误类型（`ReaError` 或本项目等价物），只在路由边界与 CLI 顶层转成输出；`catch {}` 只允许出现在 dispose / 已卸载这类可解释场景，且必须写注释说明为什么安全。
5. **模块顶层零副作用**：Host 半只在 `apply` 里做事；Client 半 bundle 顶层只允许一次 `__ModuleLoader__.load()` 调用，其余全部放进 factory 闭包。
6. **不写全局环境**：不 `setx`、不改进程级 `PATH`；需要 Node/引擎路径时从配置读绝对路径，只传给子进程。
7. **不提交构建产物与验证痕迹**：`lib/`、`node_modules/`、`coverage/`、`.e2e/`、`*.log` 只在 `.gitignore` 里，不入库。
8. **启停只改 profile 层**：停用/启用只改 `C:\Users\72440\.dsh\profiles\desktop` 的 patch；**绝不删除包内 `cordis.patch.yml` 的 `insert` 行**。删了它，profile 的 edit 行就是死配置，插件永远无法恢复。该约束由 `tests/unit/launch-contract.test.mjs` 守护。

### 1.1 启停与启动排查（固定顺序，不跳步）

1. **改前备份** profile 目录为 `.bak-YYYYMMDD-HHMM`；**改后跑 guard**：`node D:\ai_project\scripts\dsh-profile-guard.mjs --profile desktop-verify`。CLI 拒载 `desktop`，校验必须用副本。
2. **启用顺序**：在 profile 层删掉末尾用于停用的两行 → **重启 GUI**（不是刷新页面）→ 三查：① 左栏图标出现；② 3 秒后仍在；③ `curl http://127.0.0.1:64622/des-design/api/status` 返回 200。
3. **改代码后**：先 `npm run build`（`lib/` 必须新于 `src/`）再重启；HMR 只重挂 client，host 改动必须重启。
4. **排查顺序固定**：先看 patch 是否 `disabled` → 再看 `/status` 状态码 → 最后才怀疑 `order` 冲突。不要先被“通知设置”带偏。

## 2. 身份命名（一次定死，后改代价高）

| 位 | 规则 |
|---|---|
| 目录名 | `des-design` |
| 包名 `package.json.name` | `des-design` |
| 客户端模块 id（`load({id})`） | `des-design` |
| Host patch 行 `id` | `des-design` |
| 路由前缀 | `/des-design/api`（除非需求明确另有前缀） |
| 左栏 `sidebar.panellist.id` | 与 `main` 的 `key` 相同，例如 `des-design-panel` |

四者不一致会直接断链：HMR 按 id 匹配、boot graph 按包名建行、左栏点击按 id 找 `main` 面板。

**入口链路已验证（2026-12-02，桌面版实机 200），只许增量修改，不许重构：**

1. `package.json`：`dsh.bundle.patch` + `dsh.client { platform:'web', immediately:true }`；
2. `cordis.patch.yml`：`- insert:` 一行，`id` / `name` 都是 `des-design`；
3. `src/client/entry.ts`：`slots.register('main', {key})` + `slots.register('sidebar.panellist', {id, order, label})` + 3 秒心跳 `/des-design/api/status`；
4. `locale/zh.json` 的 `meta.title/description`：插件管理页读取它做展示。

## 3. 分层与依赖方向

```
src/shared   纯函数与契约，无 Node / React / I/O
src/host     Host 半：配置、服务探测、能力实现、/api 路由、错误边界
src/client   客户端半：入口注册 + UI，React 由宿主注入
src/cli      运维 CLI（doctor / verify 等）
test         单测与 HTTP 集成
docs         契约、架构、对齐、排错
```

- `shared` 不导入 `host/client/cli`；`host` 不导入 `client`；`client` 不执行进程。
- 外部接口（HTTP 路由、CLI 命令、配置 schema）只在 `docs/CONTRACT.md` 定义，代码与文档同改一次提交。
- 第三方差异（命令、参数、退出码、输出形态）只允许出现在一个适配层文件里。

## 4. 契约与版本

- 对外 DTO 与错误码集中在一个 `src/shared/contract.ts`，用 `as const` + `typeof X[number]` 派生联合类型，不手写重复枚举。
- 三个版本各自独立：包版本 `package.json.version`、接口契约 `CONTRACT_VERSION`、外部适配 `ADAPTER_VERSION`。任何不兼容的字段/语义变更都必须递增并同步文档。
- 未在 `docs/CONTRACT.md` 出现的路由，不允许被客户端调用。

## 5. 测试与提交

- 每个功能必须有直接单测；错误码路径逐一覆盖（每个 `ERROR_CODES` 分支至少一条）。
- 集成测试用真实 HTTP handler，进程边界用注入的假实现，不 mock 整个模块。
- 每个修好的 bug 留成一条回归测试。
- 提交前 `npm run ci` 必须全绿（`typecheck → test → build → verify`）；红着不提交、不打 tag。
- 阶段完成打 tag（`stage-N`），回滚用 `git checkout <tag>`。

## 6. 交付

- 交付物：源码 + `lib/` 构建产物（本地安装需要）+ `docs/` + `lib` 之外的静态资产（`locale/*.json`、`icon.svg`）。
- 文档改动与代码改动同一提交；交接文档写“当前真实状态 + 未实现事项”，不写愿景。
- 中文技术术语首次出现标注英文名，例如“客户端模块图（client module graph）”。

## 7. 与用户的协作顺序

1. 需求对齐（`docs/NEXT-PLUGIN-BRIEF.md`）→ 2. 出调研/契约文档 → 3. 用户确认 → 4. 建骨架改代码 → 5. 每阶段 CI 绿 + 验收 → 6. 交接触发。

禁止跳过第 1、3 步直接写代码。
