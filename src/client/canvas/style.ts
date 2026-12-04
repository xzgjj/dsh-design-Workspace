/**
 * 画布工位的样式（P30-4 从 `theme-core.ts` 拆出，把骨架文件的体量拉回门限内）。
 *
 * 顺序要紧：这些规则必须排在 `CORE_CSS` 之后 —— `.dsd-scroll[data-canvas="true"]`
 * 与 `.dsd-canvas-stage` 都是在通用骨架规则上做覆盖，提前会失效。
 */

export const CANVAS_CSS = `
.dsd-canvas-stage { display: flex; flex-direction: column; gap: 4px; height: calc(100vh - 168px); min-height: 320px; }
.dsd-canvas-bar { display: flex; align-items: center; justify-content: flex-end; gap: 8px; height: 28px; flex: 0 0 auto; }
.dsd-canvas-bar .dsd-btn-quiet { height: 26px; padding: 0 9px; font-size: 12px; }
.dsd-canvas-where { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.dsd-canvas-input { flex: 1 1 auto; min-width: 0; height: 28px; padding: 0 9px; border: 1px solid var(--dsd-line);
  border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text); font: inherit; font-size: 12.5px; }
.dsd-canvas-where .dsd-btn { height: 28px; padding: 0 10px; font-size: 12px; }
.dsd-canvas-note { margin: 0; font-size: 12px; color: var(--dsd-text-3); flex: 0 0 auto; }
.dsd-canvas-frame { flex: 1 1 0; width: 100%; min-height: 0; height: auto; display: block; border: 0; border-radius: 0;
  background: var(--dsd-surface); }
/* P29：画布宿主常驻面板层。只在画布页绝对铺满；其它页面整块 display:none，不留任何占位。 */
.dsd-scroll[data-canvas="true"] { position: relative; overflow: hidden; }
/* P30-2：画布页不渲染页面层（见 canvas-layer.ts）；这里再兜一层，避免任何页面层残留在宿主之上吃掉点击。 */
.dsd-scroll[data-canvas="true"] > .dsd-page-enter { pointer-events: none; }
.dsd-canvas-stage[data-visible="false"] { display: none; }
.dsd-scroll[data-canvas="true"] .dsd-canvas-stage { position: absolute; inset: 0; height: auto; min-height: 0;
  padding: 0; background: var(--dsd-bg); }
.dsd-canvas-bar-gap { flex: 1 1 auto; }
.dsd-canvas-badge { height: 22px; padding: 0 9px; border: 1px solid var(--dsd-line); border-radius: 999px;
  background: var(--dsd-surface); color: var(--dsd-text-3); font: inherit; font-size: 11.5px; cursor: pointer;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 42ch; }
.dsd-canvas-badge[data-tone="ok"] { color: var(--dsd-text-2); border-color: var(--dsd-line); }
.dsd-canvas-badge[data-tone="busy"] { color: var(--dsd-warn); border-color: var(--dsd-warn); }
.dsd-canvas-badge[data-tone="bad"] { color: var(--dsd-danger); border-color: var(--dsd-danger-line); background: var(--dsd-danger-bg); }
.dsd-canvas-inspect { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; font-size: 11.5px; color: var(--dsd-text-3); }
.dsd-canvas-path { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-canvas-meta { flex: 0 0 auto; }
.dsd-canvas-confirm { display: flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.dsd-canvas-confirm .dsd-canvas-note { color: var(--dsd-danger); }
`
