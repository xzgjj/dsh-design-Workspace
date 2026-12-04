/**
 * 融合工作台（P27）专用样式：左对话 320px + 右侧页签 + 灯箱胶片。
 *
 * 与 `theme-core.ts` 分开：这批规则只在 `.dsd-wb*` 下生效，
 * 不覆盖工位旧版式，也不碰别人的设计台。玻璃材质沿用 P27-2 的口径（模糊 + 半透明白），
 * 不用渐变、光晕与投影堆叠；动效只有位移与淡入，180ms。
 */

import { stageMaxWidthExpr } from '../shared/ppt-stage.js'

/** 16:9 舞台在高度封顶时的最大宽度；与 `ppt-stage` 的公式同源。 */
const STAGE_16_9 = stageMaxWidthExpr('16:9')

export const PPT_WORKBENCH_CSS = `
.dsd-wb-host { position: relative; display: block; min-height: 640px; overflow: auto; }
/* 最小可排版尺寸：320 对话轨 + 五页签 + 一页画面；再窄就让外层滚动，不把布局压塌。 */
.dsd-wb { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; align-items: stretch; min-width: 1080px; min-height: 640px; height: 100%; }
.dsd-wb-empty { display: block; padding: 48px 0; color: var(--dsd-text-3); font-size: 14px; }
.dsd-wb-rail { position: relative; display: flex; flex-direction: column; gap: 8px; min-height: 0; padding: 12px; border: 1px solid rgba(27,26,23,0.08); border-radius: 16px; background: rgba(255,255,255,0.72); backdrop-filter: blur(20px) saturate(120%); -webkit-backdrop-filter: blur(20px) saturate(120%); box-shadow: 0 1px 2px rgba(27,26,23,0.04); overflow: hidden; }
.dsd-wb-thread { display: flex; flex-direction: column; flex: 1; min-height: 0; }
.dsd-wb-thread .dsdc-inline { flex: 1; min-height: 0; height: 100%; }
.dsd-wb-thread .dsdc-inline .dsdc-thread { flex: 1; max-height: none; }
.dsd-wb-rail-hint { margin: 6px 4px 0; font-size: 11px; line-height: 1.5; color: var(--dsd-text-4); }
.dsd-wb-rail-empty { display: flex; flex-direction: column; gap: 8px; padding: 12px 6px; font-size: 13px; color: var(--dsd-text-2); }
.dsd-wb-main { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; }
.dsd-wb-bar { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid rgba(27,26,23,0.07); border-radius: 12px; background: rgba(255,255,255,0.66); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); }
.dsd-wb-title { font-size: 15px; font-weight: 600; color: var(--dsd-text-1); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsd-wb-rev { font-size: 12px; color: var(--dsd-text-3); font-variant-numeric: tabular-nums; }
.dsd-wb-badge { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(27,26,23,0.10); color: var(--dsd-text-3); white-space: nowrap; }
.dsd-wb-badge[data-ok="true"] { color: #0D7A4E; border-color: rgba(13,122,78,0.28); }
.dsd-wb-notice { font-size: 12px; color: var(--dsd-text-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; }
.dsd-wb-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.dsd-wb-tabs { display: flex; gap: 4px; padding: 4px; border: 1px solid rgba(27,26,23,0.07); border-radius: 12px; background: rgba(255,255,255,0.58); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
.dsd-wb-tab { flex: 1; height: 32px; border: 0; border-radius: 8px; background: transparent; color: var(--dsd-text-2); font-size: 13px; cursor: pointer; transition: background 180ms ease, color 180ms ease; }
.dsd-wb-tab:hover { background: rgba(255,255,255,0.9); }
.dsd-wb-tab[data-active="true"] { background: #FFFFFF; color: var(--dsd-text-1); box-shadow: 0 1px 2px rgba(27,26,23,0.06); }
/* 冲突横幅：只在版本被别处改过时出现，压住页签上方一行，不遮挡画面。 */
.dsd-wb-conflict { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid rgba(180,83,9,0.28); border-radius: 10px; background: rgba(255,247,237,0.92); }
.dsd-wb-conflict-text { flex: 1; min-width: 0; font-size: 12px; color: #9A3412; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 导入旧稿条：一行路径 + 确认，不弹二级窗。 */
.dsd-wb-import { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--dsd-line); border-radius: 10px; background: rgba(255,255,255,0.72); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); }
.dsd-wb-import-label { flex: 0 0 auto; font-size: 12px; color: var(--dsd-text-3); }
.dsd-wb-import-error { font-size: 12px; color: #B91C1C; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 导出产物：三行格式清单，等宽数字对齐。 */
.dsd-wb-artifacts { display: flex; flex-direction: column; gap: 4px; }
.dsd-wb-artifact { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border: 1px solid var(--dsd-line); border-radius: 8px; background: rgba(255,255,255,0.7); }
.dsd-wb-artifact-format { flex: 0 0 auto; min-width: 84px; font-size: 12px; color: var(--dsd-text-2); }
.dsd-wb-artifact-format[data-format="pptx"] { color: #1D4ED8; }
.dsd-wb-artifact-format[data-format="html"] { color: #0D7A4E; }
.dsd-wb-artifact-name { flex: 1; min-width: 0; font-size: 12px; color: var(--dsd-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-wb-artifact-size { flex: 0 0 auto; font-size: 12px; color: var(--dsd-text-4); font-variant-numeric: tabular-nums; }
.dsd-wb-body { flex: 1; min-height: 0; display: flex; }
.dsd-wb-content { display: flex; flex-direction: column; gap: 12px; width: 100%; min-height: 0; }
.dsd-wb-film { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px 10px; border: 1px solid rgba(27,26,23,0.07); border-radius: 14px; background: rgba(255,255,255,0.6); }
.dsd-wb-film-head { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--dsd-text-3); }
.dsd-wb-film-head .dsd-mini-chip { margin-left: auto; }
.dsd-wb-film-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; padding-bottom: 4px; }
.dsd-wb-card { position: relative; width: auto; min-width: 0; padding: 6px; border: 1px solid rgba(27,26,23,0.08); border-radius: 12px; background: #FFFFFF; transition: transform 180ms ease, border-color 180ms ease; }
.dsd-wb-card:hover { transform: translateY(-1px); border-color: rgba(27,26,23,0.16); }
.dsd-wb-card[data-active="true"] { border-color: var(--dsd-line-strong); box-shadow: 0 0 0 1px var(--dsd-line-strong); }
.dsd-wb-card-hit { display: block; width: 100%; padding: 0; border: 0; background: transparent; text-align: left; cursor: pointer; }
.dsd-wb-card-num { display: block; font-size: 10px; color: var(--dsd-text-4); font-variant-numeric: tabular-nums; margin-bottom: 4px; }
.dsd-wb-card-viewport { position: relative; display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; overflow: hidden; border-radius: 8px; border: 1px solid var(--dsd-line); background: #FFFFFF; }
.dsd-wb-card-fallback { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; font-size: 12px; color: var(--dsd-text-4); }
.dsd-wb-frame { border: 0; background: #FFFFFF; }
.dsd-wb-thumb-frame { position: absolute; top: 0; left: 50%; width: 960px; height: 540px; transform: translateX(-50%) scale(0.195); transform-origin: top center; pointer-events: none; }
.dsd-wb-card-meta { display: flex; align-items: baseline; gap: 6px; margin-top: 6px; }
.dsd-wb-card-title { flex: 1; font-size: 12px; color: var(--dsd-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-wb-card-layout { font-size: 10px; color: var(--dsd-text-4); }
.dsd-wb-card-tools { display: flex; gap: 4px; margin-top: 6px; }
.dsd-wb-card-tools .dsd-mini-chip { flex: 1; }
.dsd-wb-new { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 148px; border-style: dashed; background: rgba(255,255,255,0.55); color: var(--dsd-text-3); font-size: 11px; cursor: pointer; }
.dsd-wb-new-plus { font-size: 24px; line-height: 1; color: var(--dsd-text-4); }
.dsd-wb-stage-row { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 12px; min-height: 0; flex: 1; }
.dsd-wb-stage-row:has(.dsd-wb-dir) { grid-template-columns: 132px minmax(0, 1fr) 300px; }
.dsd-wb-dir { display: flex; flex-direction: column; gap: 2px; max-height: 100%; overflow: auto; padding: 4px; border: 1px solid rgba(27,26,23,0.07); border-radius: 12px; background: rgba(255,255,255,0.6); }
.dsd-wb-dir-item { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 6px; padding: 6px; border: 0; border-radius: 8px; background: transparent; text-align: left; font-size: 11px; color: var(--dsd-text-3); cursor: pointer; }
.dsd-wb-dir-item[data-active="true"] { background: #FFFFFF; color: var(--dsd-text-1); }
.dsd-wb-stage { position: relative; width: 100%; max-width: min(960px, ${STAGE_16_9}); max-height: 62vh; margin: 0 auto; border: 1px solid var(--dsd-line); border-radius: 12px; background: #FFFFFF; overflow: hidden; }
.dsd-wb-stage iframe { width: 100%; height: 100%; display: block; }
.dsd-wb-stage-main { flex: 1; }
.dsd-wb-stage-empty { display: flex; align-items: center; justify-content: center; min-height: 220px; border: 1px dashed var(--dsd-line); border-radius: 12px; color: var(--dsd-text-4); font-size: 12px; }
.dsd-wb-refine { display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; }
.dsd-wb-views { display: flex; gap: 4px; }
.dsd-wb-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
.dsd-wb-split .dsd-wb-stage { max-width: none; }
.dsd-wb-structure { display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 16px 18px; border: 1px solid var(--dsd-line); border-radius: 12px; background: #FFFFFF; overflow: auto; }
.dsd-wb-structure h3 { margin: 0; font-size: 18px; color: var(--dsd-text-1); }
.dsd-wb-structure ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 1.6; color: var(--dsd-text-2); }
.dsd-wb-structure-kicker { margin: 0; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsd-text-4); }
.dsd-wb-structure-take { margin: 0; font-size: 13px; color: var(--dsd-text-2); }
.dsd-wb-safe { position: absolute; inset: 0; pointer-events: none; border: 2px dashed rgba(0,87,184,0.35); border-radius: 12px; }
.dsd-wb-safe span { position: absolute; }
.dsd-wb-safe-v1 { top: 0; bottom: 0; left: 6%; border-left: 1px dashed rgba(0,87,184,0.22); }
.dsd-wb-safe-v2 { top: 0; bottom: 0; right: 6%; border-left: 1px dashed rgba(0,87,184,0.22); }
.dsd-wb-safe-h1 { left: 0; right: 0; top: 6%; border-top: 1px dashed rgba(0,87,184,0.22); }
.dsd-wb-safe-h2 { left: 0; right: 0; bottom: 6%; border-top: 1px dashed rgba(0,87,184,0.22); }
.dsd-wb-pick { position: absolute; left: 12px; right: 12px; bottom: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border: 1px solid rgba(27,26,23,0.12); border-radius: 12px; background: rgba(255,255,255,0.94); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); box-shadow: 0 8px 24px rgba(27,26,23,0.08); }
.dsd-wb-pick-line { margin: 0; font-size: 11px; color: var(--dsd-text-3); }
.dsd-wb-pick-old { font-size: 12px; color: var(--dsd-text-1); max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-wb-pick-input { flex: 1; min-width: 180px; height: 30px; padding: 0 8px; border: 1px solid var(--dsd-line-strong); border-radius: 8px; font-size: 13px; background: #FFFFFF; }
.dsd-wb-pick-actions { display: flex; gap: 6px; }
.dsd-wb-inspector { display: flex; flex-direction: column; gap: 8px; max-height: 100%; overflow: auto; padding: 12px; border: 1px solid rgba(27,26,23,0.08); border-radius: 12px; background: rgba(255,255,255,0.72); }
.dsd-wb-inspector-title { margin: 6px 0 0; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dsd-text-4); }
.dsd-wb-field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--dsd-text-3); }
.dsd-wb-field input, .dsd-wb-field textarea { width: 100%; padding: 6px 8px; border: 1px solid var(--dsd-line); border-radius: 8px; font-size: 12px; line-height: 1.5; color: var(--dsd-text-1); background: #FFFFFF; resize: vertical; }
.dsd-wb-field-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsd-wb-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.dsd-wb-state { display: flex; align-items: center; justify-content: center; min-height: 420px; padding: 24px; }
.dsd-wb-state-card { display: flex; flex-direction: column; gap: 10px; max-width: 420px; padding: 22px; border: 1px solid rgba(27,26,23,0.08); border-radius: 16px; background: rgba(255,255,255,0.72); }
.dsd-wb-state-title { margin: 0; font-size: 15px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-wb-state-text { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--dsd-text-3); word-break: break-all; }
.dsd-wb-state-actions { display: flex; gap: 8px; margin-top: 4px; }
.dsd-wb-layouts { align-items: center; max-height: 92px; overflow: auto; padding: 2px 0 4px; }
.dsd-wb-layouts-group { flex: 0 0 28px; font-size: 10px; letter-spacing: 0.08em; color: var(--dsd-text-4); }
.dsd-wb-nav-row { display: flex; gap: 4px; }
.dsd-wb-hint { margin: 0; font-size: 11px; line-height: 1.5; color: var(--dsd-text-4); }
.dsd-wb-scroll { display: flex; flex-direction: column; gap: 12px; width: 100%; overflow: auto; padding-right: 4px; }
.dsd-wb-block { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid rgba(27,26,23,0.08); border-radius: 14px; background: rgba(255,255,255,0.72); }
.dsd-wb-block h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-wb-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.dsd-wb-custom-list { display: flex; flex-wrap: wrap; gap: 4px; }
.dsd-wb-swatch { display: inline-block; width: 8px; height: 8px; margin-right: 4px; border-radius: 999px; vertical-align: middle; }
.dsd-wb-summary { margin: 0; font-size: 13px; color: var(--dsd-text-2); }
.dsd-wb-summary[data-ok="true"] { color: #0D7A4E; }
.dsd-wb-issues { display: flex; flex-direction: column; gap: 6px; }
.dsd-wb-issue { display: grid; grid-template-columns: 72px 64px minmax(0, 1fr); gap: 8px; align-items: baseline; padding: 8px 10px; border: 1px solid rgba(27,26,23,0.08); border-radius: 10px; background: rgba(255,255,255,0.8); text-align: left; font-size: 12px; color: var(--dsd-text-2); cursor: pointer; }
.dsd-wb-issue[data-level="error"] { border-color: rgba(200,30,30,0.24); }
.dsd-wb-issue[data-level="warn"] { border-color: rgba(172,84,17,0.22); }
.dsd-wb-issue-where { color: var(--dsd-text-3); font-variant-numeric: tabular-nums; }
.dsd-wb-issue-level { font-size: 11px; color: var(--dsd-text-4); }
.dsd-wb-issue-text { color: var(--dsd-text-1); }
.dsd-wb-rehearse { display: flex; flex-direction: column; gap: 12px; width: 100%; min-height: 0; overflow: auto; }
.dsd-wb-rehearse-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsd-wb-rehearse-count { font-size: 12px; color: var(--dsd-text-3); font-variant-numeric: tabular-nums; }
.dsd-wb-clock { font-size: 20px; font-variant-numeric: tabular-nums; color: var(--dsd-text-1); letter-spacing: 0.02em; }
.dsd-wb-clock[data-run="true"] { color: #0D7A4E; }
.dsd-wb-rehearse-stage { display: flex; justify-content: center; }
.dsd-wb-rehearse-stage .dsd-wb-stage { width: min(100%, 880px); }
.dsd-wb-notes { width: 100%; padding: 8px 10px; border: 1px solid var(--dsd-line); border-radius: 10px; font-size: 13px; line-height: 1.7; background: #FFFFFF; resize: vertical; }
.dsd-wb-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.dsd-wb-table th, .dsd-wb-table td { padding: 6px 8px; border-bottom: 1px solid var(--dsd-line); text-align: left; color: var(--dsd-text-2); font-variant-numeric: tabular-nums; }
.dsd-wb-table th { font-weight: 500; color: var(--dsd-text-4); }
.dsd-wb-table input { width: 100%; height: 26px; padding: 0 6px; border: 1px solid var(--dsd-line); border-radius: 6px; font-size: 12px; }
.dsd-wb-scenarios { display: flex; flex-direction: column; gap: 6px; }
.dsd-wb-scenario { display: grid; grid-template-columns: minmax(0, 1.4fr) 96px auto; gap: 6px; align-items: center; }
.dsd-wb-scenario input { height: 28px; padding: 0 8px; border: 1px solid var(--dsd-line); border-radius: 8px; font-size: 12px; }
.dsd-wb-bars { display: flex; flex-direction: column; gap: 6px; }
.dsd-wb-bar { position: relative; display: flex; align-items: center; gap: 8px; height: 22px; }
.dsd-wb-bar-fill { display: block; height: 10px; border-radius: 999px; background: #1B1A17; opacity: 0.82; }
.dsd-wb-bar-label { font-size: 11px; color: var(--dsd-text-3); white-space: nowrap; }
@media (max-width: 1220px) {
  .dsd-wb { grid-template-columns: 300px minmax(0, 1fr); gap: 12px; }
  .dsd-wb-stage-row { grid-template-columns: minmax(0, 1fr) 260px; }
}
@media (max-width: 1080px) {
  .dsd-wb { grid-template-columns: 280px minmax(0, 1fr); }
  .dsd-wb-stage-row { grid-template-columns: minmax(0, 1fr); }
  .dsd-wb-stage-row:has(.dsd-wb-dir) { grid-template-columns: 110px minmax(0, 1fr); }
  .dsd-wb-inspector { max-height: 360px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsd-wb-card, .dsd-wb-tab { transition: none; }
}
`
