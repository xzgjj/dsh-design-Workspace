/**
 * 工位停靠层与满高布局（P26）。
 *
 * 目的只有一个：把滚动关进左列（`.dsd-station-stage` / `.dsd-start-main`），
 * 让右缘入口与停靠列不随正文滚动。首页与作品库不加 `data-fill`，版式保持不变。
 *
 * 宽度优先级：显式像素（拖拽后）→ 44% 兜底；窄屏才退化成覆盖层。
 */

export const STATION_DOCK_CSS = `
/* 工位组满高：页面本身不滚，滚动交给左列 */
.dsd-scroll[data-fill="true"] { overflow: hidden; display: flex; flex-direction: column; }
.dsd-page-enter[data-fill="true"] { height: 100%; min-height: 0; display: flex; flex-direction: column; }
.dsd-page-enter[data-fill="true"] > .dsd-station,
.dsd-page-enter[data-fill="true"] > .dsd-page-start { flex: 1; min-height: 0; height: 100%; }
.dsd-page-enter[data-fill="true"] .dsd-page-start.dsd-start-fill { min-height: 0; overflow: hidden; padding-bottom: 0; }
.dsd-page-enter[data-fill="true"] .dsd-start-main { min-height: 0; overflow-y: auto; scrollbar-gutter: stable; }
.dsd-page-enter[data-fill="true"] .dsd-start-rail { max-height: 100%; }

/* 开始页外壳：内容 + 浏览器列 + 右缘固定轨道，三者互不覆盖 */
.dsd-page-enter[data-fill="true"] > .dsd-start-shell { flex: 1; min-height: 0; height: 100%; }
.dsd-start-shell { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 48px; min-height: 0; }
.dsd-start-shell[data-dock="true"] { grid-template-columns: minmax(0, 1fr) var(--dsd-dock-w, 44%) 48px; }
.dsd-start-shell-main { min-width: 0; min-height: 0; display: flex; overflow: hidden; }
.dsd-start-shell-main > .dsd-page-start { flex: 1; min-width: 0; height: 100%; overflow: hidden; }
.dsd-start-shell .dsd-dock { min-height: 0; }

/* 两列：左列正文/对话，右列停靠，右缘固定轨道（不叠在内容上） */
.dsd-station-columns { position: relative; flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 48px; }
.dsd-station[data-dock="true"] .dsd-station-columns { grid-template-columns: minmax(0, 1fr) var(--dsd-dock-w, 44%) 48px; }
.dsd-station-stage { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.dsd-station-stage > .dsd-station-main { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-gutter: stable; }
.dsd-station-main { width: 100%; }
.dsd-station-hint { flex: none; margin: 0; }

/* 停靠列 */
.dsd-dock { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; border-left: 1px solid var(--dsd-line); background: var(--dsd-surface); }
.dsd-dock[data-open="false"] { display: none; }
.dsd-dock-head { flex: none; display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--dsd-line); background: var(--dsd-surface-1); }
.dsd-dock-title { flex: 1; min-width: 0; font-size: 12px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-dock-close:focus-visible { outline: 2px solid #2F5BFF; outline-offset: 1px; }
.dsd-dock-close { flex: none; width: 26px; height: 26px; display: grid; place-items: center; border: 1px solid var(--dsd-line); border-radius: 7px; background: transparent; color: var(--dsd-text-3); font: inherit; font-size: 14px; cursor: pointer; }
.dsd-dock-close:hover { background: var(--dsd-surface-2); color: var(--dsd-text-1); }
.dsd-dock-panes { flex: 1; min-height: 0; position: relative; }
.dsd-dock-pane { display: none; height: 100%; min-height: 0; overflow: hidden; }
.dsd-dock-pane[data-active="true"] { display: block; }
.dsd-dock-pane > .dsd-ws-embedded { width: 100%; max-width: none; height: 100%; display: flex; flex-direction: column; min-height: 0; padding: 10px; border: 0; overflow: auto; }
/* 列头已经有“工作区”，嵌在 dock 里时只留新增按钮，避免同名列头重复 */
.dsd-dock-pane > .dsd-ws-embedded .dsdc-side-head { justify-content: flex-end; }
.dsd-dock-pane > .dsd-ws-embedded .dsdc-side-head > span { display: none; }
.dsd-dock-handle { position: absolute; left: -3px; top: 0; bottom: 0; width: 6px; cursor: col-resize; z-index: 25; background: transparent; }
.dsd-dock-handle:hover, .dsd-dock-handle:focus-visible { background: rgba(47, 91, 255, .18); outline: none; }

/* 右缘固定轨道：不参与滚动，也不盖在正文上；按钮竖排 */
.dsd-dock-rail { align-self: stretch; display: flex; flex-direction: column; align-items: center; gap: 8px; width: 48px; padding: 10px 4px; border-left: 1px solid var(--dsd-line); background: var(--dsd-surface-1); z-index: 30; }
.dsd-dock-rail-btn { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: 38px; min-height: 72px; padding: 8px 2px; border: 1px solid transparent; border-radius: 8px; background: transparent; color: var(--dsd-text-2); font: inherit; cursor: pointer; }
.dsd-dock-rail-btn:hover { background: var(--dsd-surface-2); color: var(--dsd-text-1); }
.dsd-dock-rail-btn[data-active="true"] { border-color: var(--dsd-line-strong); background: var(--dsd-surface); color: var(--dsd-text-1); }
.dsd-dock-rail-icon { font-size: 15px; line-height: 1; }
.dsd-dock-rail-label { font-size: 10px; line-height: 1.2; letter-spacing: .06em; writing-mode: vertical-rl; text-orientation: upright; }
.dsd-dock-rail-btn:focus-visible { outline: 2px solid #2F5BFF; outline-offset: 1px; }

/* 窄屏：先缩比例，再退化成覆盖层，不压坏左列 */
@media (max-width: 980px) {
  .dsd-station[data-dock="true"] .dsd-station-columns { grid-template-columns: minmax(0, 1fr) min(58%, 420px) 48px; }
  .dsd-start-shell[data-dock="true"] { grid-template-columns: minmax(0, 1fr) min(58%, 420px) 48px; }
}
@media (max-width: 720px) {
  .dsd-station[data-dock="true"] .dsd-station-columns { grid-template-columns: minmax(0, 1fr) 48px; }
  .dsd-start-shell[data-dock="true"] { grid-template-columns: minmax(0, 1fr) 48px; }
  .dsd-dock { position: absolute; right: 48px; top: 0; bottom: 0; z-index: 40; width: min(88%, 420px) !important; box-shadow: -18px 0 44px rgba(15, 23, 42, .18); }
  .dsd-dock-handle { display: none; }
}
`

