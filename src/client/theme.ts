/**
 * 样式入口：token 只在这里落地一次，页面只引用 `--dsd-*`。
 *
 * 版式是"应用内导航"：左侧 204 页面导航 + 56 顶栏 + 内容区；
 * 宿主左栏是全局插件入口，两者不混用。
 *
 * 色板：暖白单色（warm monochrome）。
 * 页面 `#FDFCFB`、侧栏 `#FAF9F7`、卡片 `#FFFFFF`、线 `#EAE7E2`、墨 `#1B1A17`。
 * 蓝色只用于焦点环，不做装饰；禁止渐变、光晕、卡片悬浮投影。
 * 例外：设置弹窗（P13-3）按用户要求采用液态玻璃（liquid glass）：半透明面板 + 模糊 + 中性白灰/黑按钮，
 * 仅作用于 `.dsd-set2*` 与弹窗内 `dsd-btn`，不外溢到页面骨架。
 *
 * 具体规则分两段：`theme-core.ts`（骨架）与 `theme-panels.ts`（设计台/流程面板）。
 */

import { CORE_CSS } from './theme-core.js'
import { CANVAS_CSS } from './canvas/style.js'
import { PANEL_CSS } from './theme-panels.js'
import { PPT_GLASS_CSS } from './ppt-glass.js'
import { PPT_WORKBENCH_CSS } from './ppt-workbench-css.js'

/**
 * P18 开始页收口样式，放在最后确保覆盖旧规则：
 * 工作区浮层落在按钮红线下方；消息流可收缩并把滚动交给自身。
 */
const START_CSS = `
.dsd-start-fill .dsd-ws-pop { top: 58px; right: 0; }
.dsd-start-fill .dsdc-inline { min-height: 0; }
.dsd-start-chat .dsdc-inline { justify-content: flex-end; }
.dsd-start-chat .dsdc-inline .dsdc-thread { min-height: 0; }
.dsd-start-center .dsd-start-main,
.dsd-start-center .dsd-start-head,
.dsd-start-center .dsd-start-chat { width: 100%; max-width: 760px; margin-left: auto; margin-right: auto; }
`

/** 拼成一份完整样式表，由 entry 注入一次。 */
export const CSS = `${CORE_CSS}
${CANVAS_CSS}
${PANEL_CSS}
${PPT_GLASS_CSS}
${PPT_WORKBENCH_CSS}
${START_CSS}`
