/**
 * 设计台与流程面板样式：设计台分组、生成闭环、五态、开始页、新建弹窗、全屏设置。
 */

export const PANEL_CSS = `/* S3 设计台：分组面板，不再平铺表单 */
.dsd-design { display: flex; flex-direction: column; gap: 14px; }
.dsd-design-group { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--dsd-border); border-radius: 8px; background: var(--dsd-surface-1); }
.dsd-design-group h3 { margin: 0; font-size: 12px; font-weight: 600; color: var(--dsd-text-2); letter-spacing: .04em; }
.dsd-design-value { margin: 0; font-size: 13px; color: var(--dsd-text-1); }
.dsd-design-row { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--dsd-text-3); }
.dsd-design-row strong { color: var(--dsd-text-2); font-weight: 500; }
.dsd-design-note { margin: 0; font-size: 11px; line-height: 1.6; color: var(--dsd-text-4); }
.dsd-design-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.dsd-mini-chip { padding: 3px 8px; border: 1px solid var(--dsd-border); border-radius: 999px; background: var(--dsd-surface-2); font-size: 11px; color: var(--dsd-text-2); cursor: pointer; }
.dsd-mini-chip[data-active="true"] { border-color: var(--dsd-accent); color: var(--dsd-accent); background: var(--dsd-accent-weak); }
.dsd-mini-chip:disabled { opacity: .5; cursor: default; }
.dsd-job { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--dsd-text-3); }
.dsd-job[data-state="failed"] { color: var(--dsd-danger); }
.dsd-job[data-state="done"] { color: var(--dsd-success); }
/* 生成闭环 */
.dsd-station-gen { display: flex; flex-direction: column; gap: 8px; padding: 12px; margin-bottom: 12px; border: 1px solid var(--dsd-border); border-radius: 8px; background: var(--dsd-surface-1); }
/* 五态 */
.dsd-state { margin: 0; padding: 8px 10px; border-radius: 6px; font-size: 12px; }
.dsd-state.is-empty { color: var(--dsd-text-3); background: var(--dsd-surface-2); }
.dsd-state.is-error { color: var(--dsd-danger); background: var(--dsd-danger-bg); }
.dsd-state.is-degraded { color: #92400e; background: rgba(245,158,11,.12); }
/* 开始页 */
.dsd-start { display: flex; flex-direction: column; gap: 18px; max-width: 760px; padding: 56px 0 32px; }
.dsd-start h1 { margin: 0; font-size: 34px; letter-spacing: -.02em; }
.dsd-start-lede { margin: 0; font-size: 14px; color: var(--dsd-text-3); }
.dsd-start .dsd-composer { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--dsd-border); border-radius: 10px; background: var(--dsd-surface-1); }
.dsd-start .dsd-composer textarea { min-height: 76px; border: 0; outline: none; resize: vertical; background: transparent; font: inherit; color: var(--dsd-text-1); }
.dsd-start .dsd-composer-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dsd-start-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.dsd-start-examples { display: flex; flex-wrap: wrap; gap: 6px; }
.dsd-start h2 { margin: 8px 0 0; font-size: 13px; font-weight: 600; color: var(--dsd-text-2); }
/* 工位开始页：雪山背景 + 液态玻璃（P14）。背景图按工位取一张，控件都压在磨砂玻璃上。 */
.dsd-page-start { max-width: 1120px; }
.dsd-start-hero { position: relative; border-radius: 20px; overflow: hidden; padding: 30px 28px 26px;
  background-size: cover; background-position: center 32%; color: #fff;
  box-shadow: 0 26px 64px rgba(24,22,42,.24), inset 0 1px 0 rgba(255,255,255,.24); }
.dsd-start-veil { position: absolute; inset: 0; background: rgba(20,18,34,.46); backdrop-filter: blur(2px); pointer-events: none; }
.dsd-start-hero-inner { position: relative; z-index: 1; display: flex; flex-direction: column; gap: 16px; max-width: 800px; }
.dsd-start-head { display: flex; align-items: center; gap: 14px; }
.dsd-start-icon { width: 46px; height: 46px; flex: 0 0 46px; display: grid; place-items: center; border-radius: 13px;
  border: 1px solid rgba(255,255,255,.42); background: rgba(255,255,255,.16); backdrop-filter: blur(16px) saturate(160%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.5), 0 8px 20px rgba(20,18,42,.2); font-size: 20px; }
.dsd-start-titles { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.dsd-start-hero h1 { margin: 0; font-size: 28px; line-height: 1.2; letter-spacing: -.02em; color: #fff; }
.dsd-start-hero .dsd-start-lede { color: rgba(255,255,255,.78); }
.dsd-start-offline { margin: 0; font-size: 13px; color: rgba(255,255,255,.72); }
.dsd-start-error { margin: 0; font-size: 12px; color: #FFD9D4; }
.dsd-start-hero .dsd-start-examples { flex-direction: column; gap: 8px; margin-top: 2px; }
.dsd-start-hero .dsd-start-examples h2 { margin: 0; font-size: 11px; letter-spacing: .06em; color: rgba(255,255,255,.6); }
.dsd-start-recent { margin-top: 26px; }
/* 液态玻璃按钮：白灰玻璃为主，主操作按参考图用同一族紫蓝强调。 */
.dsd-glass-btn { padding: 9px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,.42);
  background: rgba(255,255,255,.2); color: #fff; font: inherit; font-size: 12.5px; cursor: pointer;
  backdrop-filter: blur(14px) saturate(160%); box-shadow: inset 0 1px 0 rgba(255,255,255,.45), 0 6px 16px rgba(20,18,42,.14);
  transition: background .18s ease, transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease; }
.dsd-glass-btn:hover { background: rgba(255,255,255,.3); transform: translateY(-1px); }
.dsd-glass-btn:active { transform: scale(.97); }
.dsd-glass-btn:disabled { opacity: .5; transform: none; cursor: not-allowed; }
.dsd-glass-btn-primary { background: rgba(128,106,255,.92); border-color: rgba(173,155,255,.85);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 10px 26px rgba(108,82,255,.38); }
.dsd-glass-btn-primary:hover { background: rgba(140,120,255,.98); }
.dsd-chip-btn { padding: 7px 12px; border-radius: 999px; border: 1px solid rgba(255,255,255,.34);
  background: rgba(255,255,255,.14); color: rgba(255,255,255,.9); font: inherit; font-size: 12px; text-align: left;
  cursor: pointer; backdrop-filter: blur(12px) saturate(150%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.35); transition: background .16s ease, transform .16s ease; }
.dsd-chip-btn:hover { background: rgba(255,255,255,.24); transform: translateY(-1px); }
/* 内联对话：默认浅色玻璃，放进开始页时切成深色玻璃。 */
.dsdc-inline { display: flex; flex-direction: column; gap: 10px; }
.dsdc-thread { display: flex; flex-direction: column; gap: 8px; max-height: 190px; overflow: auto; }
.dsdc-turn { display: flex; flex-direction: column; gap: 4px; padding: 9px 12px; border-radius: 12px;
  border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.7); font-size: 12.5px; color: var(--dsd-text-1); }
.dsdc-turn[data-role="user"] { align-self: flex-end; max-width: 82%; background: rgba(244,243,240,.9); }
.dsdc-turn-head { font-size: 11px; color: var(--dsd-text-4); }
.dsdc-turn-body { line-height: 1.55; white-space: pre-wrap; }
.dsdc-input-row { display: flex; align-items: flex-end; gap: 10px; }
.dsdc-input { flex: 1; min-height: 74px; padding: 12px 14px; border-radius: 12px; resize: vertical;
  border: 1px solid rgba(27,26,23,.1); background: rgba(255,255,255,.82); font: inherit; font-size: 13px; color: var(--dsd-text-1); }
.dsdc-input:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsdc-input-actions { display: flex; }
.dsdc-btn { padding: 9px 16px; border-radius: 999px; border: 1px solid rgba(27,26,23,.12);
  background: rgba(255,255,255,.9); color: var(--dsd-text-1); font: inherit; font-size: 12.5px; cursor: pointer;
  transition: background .16s ease, transform .16s ease; }
.dsdc-btn[data-primary="true"] { background: #1B1A17; border-color: #1B1A17; color: #fff; }
.dsdc-btn:disabled { opacity: .45; cursor: not-allowed; }
.dsdc-error { margin: 0; font-size: 12px; color: var(--dsd-danger); }
/* 开始页里的对话覆盖层：半透明白玻璃，文字转白。 */
.dsd-start-hero .dsdc-inline { padding: 12px; border-radius: 16px; border: 1px solid rgba(255,255,255,.34);
  background: rgba(255,255,255,.13); backdrop-filter: blur(22px) saturate(170%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.4), 0 14px 34px rgba(20,18,42,.18); }
.dsd-start-hero .dsdc-turn { border-color: rgba(255,255,255,.26); background: rgba(255,255,255,.12); color: rgba(255,255,255,.94); }
.dsd-start-hero .dsdc-turn[data-role="user"] { background: rgba(255,255,255,.2); }
.dsd-start-hero .dsdc-turn-head { color: rgba(255,255,255,.6); }
.dsd-start-hero .dsdc-input { border-color: rgba(255,255,255,.34); background: rgba(255,255,255,.12); color: #fff; backdrop-filter: blur(10px); }
.dsd-start-hero .dsdc-input::placeholder { color: rgba(255,255,255,.55); }
.dsd-start-hero .dsdc-btn { border-color: rgba(255,255,255,.4); background: rgba(255,255,255,.18); color: #fff;
  backdrop-filter: blur(14px); box-shadow: inset 0 1px 0 rgba(255,255,255,.4); }
.dsd-start-hero .dsdc-btn[data-primary="true"] { background: rgba(128,106,255,.94); border-color: rgba(173,155,255,.9);
  box-shadow: 0 10px 26px rgba(108,82,255,.38), inset 0 1px 0 rgba(255,255,255,.35); }
/* 新建弹窗与抽屉 */
.dsd-dialog.dsd-new { width: min(760px, 92vw); max-height: 88vh; overflow: auto; }
.dsd-new-tabs { display: flex; gap: 6px; border-bottom: 1px solid var(--dsd-border); padding-bottom: 8px; }
.dsd-new-body { display: flex; flex-direction: column; gap: 10px; padding: 12px 0; }
.dsd-new-body label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--dsd-text-3); }
.dsd-new-body input, .dsd-new-body select, .dsd-new-body textarea { padding: 6px 8px; border: 1px solid var(--dsd-border); border-radius: 6px; background: var(--dsd-surface-1); font: inherit; font-size: 13px; color: var(--dsd-text-1); }
.dsd-new-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 8px; border-top: 1px solid var(--dsd-border); }
.dsd-drawer { position: absolute; inset: 0; display: flex; justify-content: flex-end; background: rgba(15,23,42,.32); z-index: 40; }
.dsd-drawer-panel { width: min(420px, 92vw); height: 100%; display: flex; flex-direction: column; gap: 10px; padding: 16px; background: var(--dsd-surface-1); box-shadow: -12px 0 32px rgba(15,23,42,.12); overflow: auto; }
.dsd-drawer-item { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid var(--dsd-border); border-radius: 8px; background: var(--dsd-surface-2); text-align: left; cursor: pointer; }
/* P13-3 设置弹窗：遮罩 + 居中面板 + 顶部横排玻璃页签（交互对齐 dsh-media-desk） */
.dsd-set2-mask { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; padding: 24px;
  background: rgba(240,243,247,.42); backdrop-filter: blur(16px) saturate(130%); }
.dsd-set2 { width: min(900px, 94vw); height: min(760px, 88vh); display: flex; flex-direction: column; overflow: hidden;
  border: 1px solid rgba(255,255,255,.72); border-radius: 20px;
  background: rgba(255,255,255,.9);
  backdrop-filter: blur(30px) saturate(150%);
  box-shadow: 0 32px 80px rgba(15,23,42,.18), inset 0 1px 0 rgba(255,255,255,.9); }
.dsd-set2-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px; border-bottom: 1px solid rgba(27,26,23,.07); }
.dsd-set2-head h2 { flex: 1; margin: 0; font-size: 17px; }
.dsd-set2-model { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--dsd-text-3); }
.dsd-set2-close { width: 32px; height: 32px; font-size: 18px; line-height: 1; border-radius: 10px; }
.dsd-set2-tabs { display: flex; flex: 0 0 auto; gap: 8px; padding: 10px 14px; overflow-x: auto; scrollbar-width: thin;
  border-bottom: 1px solid rgba(27,26,23,.06); background: rgba(255,255,255,.4); }
.dsd-set2-tab { display: inline-flex; align-items: center; gap: 7px; flex: 0 0 auto; padding: 8px 14px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.7); background: rgba(255,255,255,.62); color: var(--dsd-text-2);
  font: inherit; font-size: 13px; white-space: nowrap; cursor: pointer; backdrop-filter: blur(14px);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.8), 0 4px 12px rgba(15,23,42,.05);
  transition: background .18s ease, color .18s ease, border-color .18s ease, transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease; }
.dsd-set2-tab::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .22;
  transform: scale(.9); transition: opacity .18s ease, transform .18s ease; }
.dsd-set2-tab:hover { background: rgba(255,255,255,.86); color: var(--dsd-text-1); transform: translateY(-1px); }
.dsd-set2-tab:active { transform: scale(.97); }
.dsd-set2-tab[data-active="true"] { background: rgba(255,255,255,.96); border-color: rgba(27,26,23,.16); color: var(--dsd-text-1);
  box-shadow: 0 8px 20px rgba(15,23,42,.1), inset 0 1px 0 #fff; }
.dsd-set2-tab[data-active="true"]::before { opacity: 1; transform: scale(1); background: var(--dsd-text-1); }
.dsd-set2-tab:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 2px; }
.dsd-set2-body { flex: 1; min-height: 0; overflow: auto; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px;
  animation: dsd-set2-page-in var(--dsd-dur-panel) cubic-bezier(.2,.8,.2,1); }
@keyframes dsd-set2-page-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.dsd-set2-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; border-top: 1px solid rgba(27,26,23,.07); }
.dsd-set2-section { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 14px;
  border: 1px solid rgba(255,255,255,.8); background: rgba(255,255,255,.72);
  box-shadow: inset 0 1px 0 #fff, 0 6px 18px rgba(15,23,42,.045); }
.dsd-set2-section h3 { margin: 0; font-size: 13px; color: var(--dsd-text-2); }
.dsd-set2-rows { display: flex; flex-direction: column; gap: 8px; }
.dsd-set2-card { display: flex; flex-direction: column; gap: 8px; max-width: 720px; padding: 14px 16px; border-radius: 14px;
  border: 1px solid rgba(255,255,255,.55); background: rgba(255,255,255,.5); }
.dsd-set2-card h3 { margin: 0; font-size: 13px; color: var(--dsd-text-2); }
.dsd-set2-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; }
.dsd-set2-row[data-tone="ok"] .dsd-set2-row-value { color: var(--dsd-success); }
.dsd-set2-row[data-tone="warn"] .dsd-set2-row-value { color: var(--dsd-warn); }
.dsd-set2-note { margin: 0; font-size: 11px; color: var(--dsd-text-4); }
.dsd-set2 select, .dsd-set2-body select, .dsd-set2-body input[type="text"] { padding: 6px 9px; border-radius: 9px;
  border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.62); font: inherit; font-size: 12px; color: var(--dsd-text-1);
  backdrop-filter: blur(10px); transition: background .16s ease, border-color .16s ease, box-shadow .16s ease; }
.dsd-set2 select:hover, .dsd-set2-body input[type="text"]:hover { background: rgba(255,255,255,.78); }
.dsd-set2 select:focus-visible, .dsd-set2-body input[type="text"]:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
/* 弹窗内所有按钮统一为玻璃质感；主按钮用半透明黑，贴合白灰/黑的中性色板。 */
.dsd-set2 .dsd-btn, .dsd-set2 .dsd-icon-btn { border-radius: 10px; border: 1px solid rgba(255,255,255,.55);
  background: rgba(255,255,255,.55); backdrop-filter: blur(12px);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.7), 0 4px 12px rgba(15,23,42,.05);
  transition: background .16s ease, transform .16s cubic-bezier(.2,.8,.2,1), box-shadow .16s ease; }
.dsd-set2 .dsd-btn:hover, .dsd-set2 .dsd-icon-btn:hover { background: rgba(255,255,255,.74); transform: translateY(-1px); }
.dsd-set2 .dsd-btn:active, .dsd-set2 .dsd-icon-btn:active { transform: scale(.97); }
.dsd-set2 .dsd-btn-primary { background: rgba(58,56,50,.92); border-color: rgba(58,56,50,.95); color: #fff;
  box-shadow: 0 10px 24px rgba(15,23,42,.14), inset 0 1px 0 rgba(255,255,255,.18); }
.dsd-set2 .dsd-btn-primary:hover { background: rgba(38,37,33,.98); }
.dsd-set2 .dsd-btn:disabled, .dsd-set2 .dsd-icon-btn:disabled { opacity: .45; transform: none; cursor: not-allowed; }
@media (max-width: 720px) {
  .dsd-set2 { width: 96vw; height: 92vh; }
  .dsd-set2-head { flex-wrap: wrap; }
}
@media (max-width: 1180px) {
  .dsd-nav { width: 176px; flex-basis: 176px; }
  .dsd-search { width: 180px; }
  .dsd-grid[data-cols="4"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 980px) {
  .dsd-nav { width: 56px; flex-basis: 56px; padding: 14px 8px; }
  .dsd-nav-head .dsd-nav-title, .dsd-nav-group-label, .dsd-nav-label, .dsd-nav-foot { display: none; }
  .dsd-nav-item { justify-content: center; padding: 0; }
  .dsd-nav-mark { display: none; }
  .dsd-grid[data-cols="4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsd-home-title { font-size: 30px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsd-root * { transition-property: opacity !important; transition-duration: var(--dsd-dur-fade) !important; animation-duration: 1ms !important; }
  .dsd-root .dsd-page-enter, .dsd-root .dsd-overlay, .dsd-root .dsd-dialog { animation: dsd-fade var(--dsd-dur-fade) ease-out both !important; }
  .dsd-root .dsd-nav-pill, .dsd-root .dsd-tab-pill { transition: none !important; }
}
/* 模板视图：主题卡网格（与工位其它卡片同一套边框与圆角） */
.dsd-theme-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; width: min(720px, 100%); margin: 0 auto; }
.dsd-theme-card { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; text-align: left; padding: 14px 16px;
  border: 1px solid var(--dsd-line); border-radius: 12px; background: var(--dsd-surface); cursor: pointer; }
.dsd-theme-card:hover { border-color: var(--dsd-line-strong); }
.dsd-theme-card:disabled { opacity: .5; cursor: default; }
.dsd-theme-name { font-size: 14px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-theme-note { font-size: 12px; color: var(--dsd-text-3); }
/* 模型助手：提供方分组 + 可选模型胶囊，选中态与页签同一套明亮玻璃。 */
.dsd-set2-model-group { display: flex; flex-direction: column; gap: 6px; }
.dsd-set2-model-provider { font-size: 11px; letter-spacing: .04em; color: var(--dsd-text-4); }
.dsd-set2-model-list { display: flex; flex-wrap: wrap; gap: 6px; }
.dsd-set2-model-pill { padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(255,255,255,.75);
  background: rgba(255,255,255,.6); color: var(--dsd-text-2); font: inherit; font-size: 12px; cursor: pointer;
  backdrop-filter: blur(12px); box-shadow: inset 0 1px 0 rgba(255,255,255,.85);
  transition: background .16s ease, color .16s ease, border-color .16s ease, transform .16s cubic-bezier(.2,.8,.2,1); }
.dsd-set2-model-pill:hover { background: rgba(255,255,255,.9); color: var(--dsd-text-1); transform: translateY(-1px); }
.dsd-set2-model-pill:active { transform: scale(.97); }
.dsd-set2-model-pill[data-active="true"] { background: rgba(255,255,255,.98); border-color: rgba(27,26,23,.22);
  color: var(--dsd-text-1); font-weight: 600; box-shadow: 0 4px 12px rgba(15,23,42,.08); }
/* 生图接入面板：字段两列排，按钮一行；与设置页其它分组同一套边框。 */
.dsd-set2-image { display: flex; flex-direction: column; gap: 10px; max-width: 640px; }
.dsd-set2-field { display: grid; grid-template-columns: 96px minmax(0, 1fr); align-items: center; gap: 10px; font-size: 12px; color: var(--dsd-text-3); }
.dsd-set2-field input, .dsd-set2-field select { padding: 6px 9px; border-radius: 9px; border: 1px solid rgba(27,26,23,.08);
  background: rgba(255,255,255,.62); font: inherit; font-size: 12px; color: var(--dsd-text-1); backdrop-filter: blur(10px);
  transition: background .16s ease, border-color .16s ease; }
.dsd-set2-field input:hover, .dsd-set2-field select:hover { background: rgba(255,255,255,.78); }
.dsd-set2-check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsd-text-2); }
.dsd-set2-check input { accent-color: #1B1A17; }
.dsd-set2-actions { display: flex; gap: 8px; flex-wrap: wrap; }
`