#!/usr/bin/env node
/**
 * 构建入口：两趟 esbuild。
 *   host   -> lib/host/index.js（Node ESM，node:* 外置）
 *   client -> lib/client.js    （浏览器 IIFE，调用 window.__ModuleLoader__）
 */
import { build } from 'esbuild'
import { mkdir } from 'node:fs/promises'

const shared = {
  bundle: true,
  sourcemap: true,
  logLevel: 'info',
  legalComments: 'none',
}

await mkdir('lib/host', { recursive: true })

await build({
  ...shared,
  entryPoints: ['src/host/index.ts'],
  outfile: 'lib/host/index.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/cli/index.ts'],
  outfile: 'lib/cli.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

// 桥进程入口单独成包：MCP 客户端 spawn 的是这个文件，不能并进 host 通道。
await build({
  ...shared,
  entryPoints: ['src/bridge.ts'],
  outfile: 'lib/bridge.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
})

await build({
  ...shared,
  entryPoints: ['src/client/entry.ts'],
  outfile: 'lib/client.js',
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
})

// 客户端里可单测的纯逻辑单独出 Node ESM，测试不必启动 IIFE bundle。
await build({
  ...shared,
  entryPoints: ['src/client/conversation/sse.ts'],
  outfile: 'lib/conversation-sse.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// fetch 绑定是纯函数：单测直接验证"接收者固定为全局对象"，不必启动浏览器。
await build({
  ...shared,
  entryPoints: ['src/client/fetch.ts'],
  outfile: 'lib/client-fetch.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 视图契约同样是纯逻辑：宿主字段怎么归一，值得单独锁测试。
await build({
  ...shared,
  entryPoints: ['src/shared/chat-view.ts'],
  outfile: 'lib/conversation-view-contract.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/client/web/register.ts'],
  outfile: 'lib/web-preview.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 生图面板的载荷语义（密钥空串不改）是纯函数，单独出 Node ESM 便于单测。
await build({
  ...shared,
  entryPoints: ['src/client/settings/image-panel.ts'],
  outfile: 'lib/settings-image-panel.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 设置弹窗的交互（遮罩关闭、× 关闭、Esc 注册）只依赖注入的 React，可离线单测。
await build({
  ...shared,
  entryPoints: ['src/client/settings/page.ts'],
  outfile: 'lib/settings-page.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/client/web/preview-tab.ts'],
  outfile: 'lib/web-preview-tab.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// P26 浏览器面板：地址判定、空白态、缩放与宽度夹紧是纯函数，单测直接跑这一份。
await build({
  ...shared,
  entryPoints: ['src/client/browser/model.ts'],
  outfile: 'lib/browser-model.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// P26-2 页签对象：打开去重/关闭兜底/标题，纯函数，无 React 依赖。
await build({
  ...shared,
  entryPoints: ['src/client/browser/tabs.ts'],
  outfile: 'lib/browser-tabs.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// P26-2 页签条：只产 React 元素，Node 测试用一个假 createElement 即可验证点击端口。
await build({
  ...shared,
  entryPoints: ['src/client/browser/tab-strip.ts'],
  outfile: 'lib/browser-tab-strip.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 停靠列的偏好解析/夹紧同样不碰 DOM，可离线验证坏存储的自愈。
await build({
  ...shared,
  entryPoints: ['src/client/station/dock.ts'],
  outfile: 'lib/station-dock.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 浏览器组件本身也可用记录型 React 桩驱动：断言顺序与端口，不启动浏览器。
await build({
  ...shared,
  entryPoints: ['src/client/browser/view.ts'],
  outfile: 'lib/browser-view.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 停靠层装配（工位内右栏）：验证 hook 能在 Node 里加载，不依赖 DOM。
await build({
  ...shared,
  entryPoints: ['src/client/station/browser-dock.ts'],
  outfile: 'lib/browser-dock.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 卡片工位真引擎（P22）：计划层 / 渲染 / 工具 / 工位服务都能在 Node 里直测。
await build({
  ...shared,
  entryPoints: ['src/shared/card-plan.ts'],
  outfile: 'lib/card-plan.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/shared/card-render.ts'],
  outfile: 'lib/card-render.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/host/services/stations.ts'],
  outfile: 'lib/stations.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/host/conversation/card-tools.ts'],
  outfile: 'lib/card-tools.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

await build({
  ...shared,
  entryPoints: ['src/client/canvas/view.ts'],
  outfile: 'lib/canvas-view.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 页内保存桥（P29）：纯状态机 + fetch 包装，不碰真实 DOM 之外的东西，可在 Node 里用假 window 驱动。
await build({
  ...shared,
  entryPoints: ['src/canvas-drawai/save-bridge.ts'],
  outfile: 'lib/canvas-save-bridge.js',
  platform: 'node',
  format: 'esm',
  target: 'node22',
})

// 追踪三件套、CLI 与模型路由：纯逻辑，单独成包便于单测直接 import，不把整个 host 入口拖进测试。
for (const [entry, outfile] of [
  // 路由前缀与路径拼装的唯一出口；单测直接验证拼接形状。
  ['src/shared/api-paths.ts', 'lib/api-paths.js'],
  ['src/shared/trace.ts', 'lib/trace-shared.js'],
  ['src/host/trace/store.ts', 'lib/trace-store.js'],
  ['src/host/trace/recorder.ts', 'lib/trace-recorder.js'],
  ['src/cli/trace.ts', 'lib/cli-trace.js'],
  ['src/client/design-prefs.ts', 'lib/design-prefs.js'],
  ['src/shared/canvas-save.ts', 'lib/canvas-save.js'],
  // 画布保存状态机（P31-C4 从 save-bridge 拆出）：单独成包，单测直接 import。
  ['src/canvas-drawai/save-state.ts', 'lib/canvas-save-state.js'],
  // 对话共用钩子与桥接（P31-D）：就绪交接与停靠入参拼装是纯函数，可脱离浏览器验证。
  ['src/client/conversation/chat-hooks.ts', 'lib/chat-hooks.js'],
  // 工位保存与动作（P31-C7 从 station/view 拆出）：状态提示与检查汇总可在 Node 里直测。
  ['src/client/station/save.ts', 'lib/station-save.js'],
  ['src/client/station/actions.ts', 'lib/station-actions.js'],
  ['src/client/open-work.ts', 'lib/open-work.js'],
  ['src/client/nav.ts', 'lib/nav.js'],
  // 画布页是否叠页面层的纯决策（P30 命中层修复）：单独成包，单测直接 import。
  ['src/client/canvas-layer.ts', 'lib/canvas-layer.js'],
  // 画布样式与文案（P30-4 从 theme-core / locale-* 拆出）：单独成包，单测直接 import 校验搬迁无损。
  ['src/client/canvas/style.ts', 'lib/canvas-style.js'],
  ['src/client/canvas/locale.ts', 'lib/canvas-locale.js'],
  // 桥接试调用区（P32-S4）：拆出子渲染后用假 el 直接断言元素树。
  ['src/client/settings/bridge-sections.ts', 'lib/bridge-sections.js'],
  ['src/shared/web-samples.ts', 'lib/web-samples.js'],
  ['src/shared/annotation-brief.ts', 'lib/annotation-brief.js'],
  ['src/client/web/dispatch-chat.ts', 'lib/web-dispatch.js'],
  ['src/client/conversation/style.ts', 'lib/conversation-style.js'],
  ['src/client/conversation/chat-client.ts', 'lib/chat-client.js'],
  ['src/client/conversation/activity.ts', 'lib/conversation-activity.js'],
  ['src/client/conversation/live.ts', 'lib/conversation-live.js'],
  ['src/client/conversation/inline-view.ts', 'lib/conversation-inline-view.js'],
  ['src/client/conversation/questions.ts', 'lib/conversation-questions.js'],
  ['src/client/conversation/scroll.ts', 'lib/conversation-scroll.js'],
  ['src/client/conversation/question-nav.ts', 'lib/conversation-question-nav.js'],
  ['src/client/conversation/files.ts', 'lib/conversation-files.js'],
  ['src/client/conversation/works.ts', 'lib/conversation-works.js'],
  ['src/client/conversation/models.ts', 'lib/conversation-models.js'],
  ['src/client/conversation/skills.ts', 'lib/conversation-skills.js'],
  ['src/client/conversation/inline-host.ts', 'lib/conversation-inline-host.js'],
  ['src/client/conversation/subagents.ts', 'lib/conversation-subagents.js'],
  ['src/client/conversation/composer-token.ts', 'lib/conversation-composer.js'],
  ['src/client/conversation/picker.ts', 'lib/conversation-picker.js'],
  ['src/client/conversation/composer.ts', 'lib/conversation-composer-view.js'],
  ['src/client/conversation/dialogue.ts', 'lib/conversation-dialogue.js'],
  ['src/client/conversation/inline.ts', 'lib/conversation-inline.js'],
  ['src/client/conversation/format.ts', 'lib/conversation-format.js'],
  ['src/client/conversation/render-turn.ts', 'lib/conversation-render.js'],
  ['src/client/conversation/question-card.ts', 'lib/conversation-question.js'],
  ['src/client/conversation/stats-view.ts', 'lib/conversation-stats.js'],
  ['src/client/conversation/session-model.ts', 'lib/conversation-session-model.js'],
  ['src/client/conversation/sessions.ts', 'lib/conversation-sessions.js'],
  ['src/client/conversation/registry.ts', 'lib/conversation-registry.js'],
  ['src/client/station/profile.ts', 'lib/station-profile.js'],
  ['src/host/routes/misc.ts', 'lib/host/routes/misc.js'],
  // 输出预算属于对外配置：钳制规则单独成包，单测直接验证。
  ['src/host/config.ts', 'lib/host-config.js'],
  ['src/client/conversation/export-dialog.ts', 'lib/conversation-export-dialog.js'],
  ['src/client/conversation/workspace.ts', 'lib/conversation-workspace.js'],
  ['src/host/storage/export-dest.ts', 'lib/export-dest.js'],
  ['src/host/conversation/design-agent.ts', 'lib/design-agent.js'],
  ['src/host/conversation/page-tools.ts', 'lib/page-tools.js'],
  ['src/host/conversation/design-skills.ts', 'lib/design-skills.js'],
  ['src/host/conversation/skills.ts', 'lib/skill-catalog.js'],
  ['src/host/conversation/sse-response.ts', 'lib/sse-response.js'],
  ['src/client/conversation/draft-store.ts', 'lib/conversation-draft-store.js'],
  ['src/shared/bridge.ts', 'lib/bridge-shared.js'],
  ['src/host/bridge/policy.ts', 'lib/bridge-policy.js'],
  ['src/host/bridge/log.ts', 'lib/bridge-log.js'],
  ['src/host/bridge/presence.ts', 'lib/bridge-presence.js'],
  ['src/host/bridge/snippet.ts', 'lib/bridge-snippet.js'],
  ['src/cli/bridge.ts', 'lib/bridge-cli.js'],
  ['src/client/settings/bridge-panel.ts', 'lib/bridge-panel.js'],
]) {
  await build({
    ...shared,
    entryPoints: [entry],
    outfile,
    platform: 'node',
    format: 'esm',
    target: 'node22',
  })
}

// 画布工位（drawai 引擎，P19）：vendor 源码拼成 factory，再打成独立 bundle 交给 iframe。
{
  const { buildDrawaiCanvas } = await import('./vendor-drawai/build-canvas.mjs')
  await buildDrawaiCanvas()
}

