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
/* 工位开始页：对话外一律是页面底色；对话只占一块，不再铺满整页。 */
.dsd-page-start { display: flex; flex-direction: column; gap: 16px; max-width: 920px; background: transparent; }
/* 开始页要占满可视高度：标题与示例在上，输入卡沉底，中间整段留给回答。 */
.dsd-start-fill { min-height: calc(100vh - 140px); padding-bottom: 20px; position: relative; }
.dsd-start-fill .dsd-ws-pop { top: 58px; right: 0; }
.dsd-start-workspace { margin-left: auto; flex: 0 0 auto; }
/* 两栏：左边对话，右边新建；右栏自上而下把表单铺开（P19-1）。 */
.dsd-page-start.dsd-start-split { max-width: 1180px; display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(340px, 400px); gap: 28px; align-items: start; }
.dsd-start-main { position: relative; display: flex; flex-direction: column; gap: 16px;
  min-width: 0; min-height: calc(100vh - 140px); }
.dsd-start-rail { position: sticky; top: 8px; display: flex; flex-direction: column; gap: 12px; min-width: 0;
  max-height: calc(100vh - 120px); overflow: auto; padding: 16px; border: 1px solid rgba(27,26,23,.09); border-radius: 16px;
  background: rgba(255,255,255,.72); backdrop-filter: blur(18px) saturate(150%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 12px 30px rgba(27,26,23,.06); }
.dsd-start-rail[data-open="true"] { background: rgba(255,255,255,.92); }
.dsd-start-rail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.dsd-start-rail-title { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.dsd-start-rail-title h2 { margin: 0; font-size: 15px; letter-spacing: -.01em; color: var(--dsd-text-1); }
.dsd-start-rail-note { margin: 0; font-size: 11.5px; line-height: 1.6; color: var(--dsd-text-4); }
.dsd-start-new { flex: 0 0 auto; height: 32px; padding: 0 16px; border-radius: 999px; border: 1px solid #1B1A17;
  background: #1B1A17; color: #fff; font: inherit; font-size: 12.5px; cursor: pointer; }
.dsd-start-new:hover { background: #2C2A26; }
.dsd-start-rail-routes { list-style: none; display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; }
.dsd-start-rail-route { display: flex; gap: 8px; align-items: baseline; padding: 8px 10px; border: 1px dashed rgba(27,26,23,.12);
  border-radius: 10px; font-size: 12px; color: var(--dsd-text-3); }
.dsd-start-rail-dot { color: var(--dsd-accent); }
@media (max-width: 1080px) {
  .dsd-page-start.dsd-start-split { grid-template-columns: minmax(0, 1fr); max-width: 920px; }
  .dsd-start-rail { position: static; max-height: none; }
}
.dsd-start-chat { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.dsd-start-chat .dsdc-inline { flex: 1; min-height: 0; height: 100%; }
.dsd-start-chat .dsdc-inline .dsdc-thread { flex: 1; max-height: none; }
.dsd-start-head { display: flex; align-items: center; gap: 12px; }
.dsd-start-ident { display: flex; align-items: center; gap: 10px; min-width: 0; }
.dsd-start-icon { width: 42px; height: 42px; flex: 0 0 42px; display: grid; place-items: center; border-radius: 12px;
  border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.72); backdrop-filter: blur(16px) saturate(150%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 6px 18px rgba(27,26,23,.06); font-size: 18px; color: var(--dsd-text-2); }
.dsd-start-head h1 { margin: 0; font-size: 26px; line-height: 1.2; letter-spacing: -.02em; color: var(--dsd-text-1); }
.dsd-start-offline { margin: 0; font-size: 13px; color: var(--dsd-text-4); }
.dsd-start-error { margin: 0; font-size: 12px; color: var(--dsd-danger); }
.dsd-start-examples { flex-direction: column; gap: 8px; margin-top: 2px; }
.dsd-start-examples h2 { margin: 0; font-size: 11px; letter-spacing: .06em; color: var(--dsd-text-4); }
/* 液态玻璃按钮：浅色磨砂玻璃，不用紫色；主操作只是更亮的白玻璃。 */
.dsd-glass-btn { padding: 9px 16px; border-radius: 999px; border: 1px solid rgba(27,26,23,.1);
  background: rgba(255,255,255,.72); color: var(--dsd-text-1); font: inherit; font-size: 12.5px; cursor: pointer;
  backdrop-filter: blur(14px) saturate(150%); box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 6px 16px rgba(27,26,23,.06);
  transition: background .18s ease, transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease; }
.dsd-glass-btn:hover { background: rgba(255,255,255,.88); transform: translateY(-1px); }
.dsd-glass-btn:active { transform: scale(.97); }
.dsd-glass-btn:disabled { opacity: .5; transform: none; cursor: not-allowed; }
.dsd-glass-btn-primary { background: rgba(255,255,255,.92); border-color: rgba(27,26,23,.14); font-weight: 600;
  box-shadow: inset 0 1px 0 rgba(255,255,255,1), 0 10px 24px rgba(27,26,23,.1); }
.dsd-glass-btn-primary:hover { background: #fff; }
.dsd-chip-btn { padding: 7px 12px; border-radius: 999px; border: 1px solid rgba(27,26,23,.09);
  background: rgba(255,255,255,.62); color: var(--dsd-text-2); font: inherit; font-size: 12px; text-align: left;
  cursor: pointer; backdrop-filter: blur(12px) saturate(150%);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.9); transition: background .16s ease, transform .16s ease; }
.dsd-chip-btn:hover { background: rgba(255,255,255,.86); transform: translateY(-1px); }
/* 内联对话：只保留一个输入卡片，没有外层白框；新建与发送都压在卡片内部两角。 */
.dsdc-inline { display: flex; flex-direction: column; gap: 10px; }
.dsdc-inline .dsdc-thread { flex: none; max-height: 132px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.dsdc-inline .dsdc-turn { display: flex; flex-direction: column; gap: 4px; padding: 9px 12px; border-radius: 12px;
  border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.7); font-size: 12.5px; color: var(--dsd-text-1); }
.dsdc-inline .dsdc-turn[data-role="user"] { align-self: flex-end; max-width: 82%; background: rgba(244,243,240,.9); }
.dsdc-inline .dsdc-turn-head { font-size: 11px; color: var(--dsd-text-4); }
.dsdc-inline .dsdc-turn-body { line-height: 1.55; white-space: pre-wrap; }
.dsdc-inline .dsdc-composer { position: relative; height: 132px; display: block; padding: 0; }
.dsdc-inline .dsdc-box { position: relative; box-sizing: border-box; height: 100%; padding: 12px 14px 46px;
  border-radius: 16px; border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.82);
  backdrop-filter: blur(20px) saturate(150%); box-shadow: inset 0 1px 0 rgba(255,255,255,.9), 0 12px 30px rgba(27,26,23,.06); }
.dsdc-inline .dsdc-input { width: 100%; height: 100%; min-height: 0; max-height: none; padding: 0; border: 0; border-radius: 0; resize: none;
  background: transparent; outline: none; font: inherit; font-size: 13px; line-height: 1.5; color: var(--dsd-text-1); }
.dsdc-inline .dsdc-composer-foot { position: absolute; left: 14px; right: 12px; bottom: 12px;
  display: flex; align-items: center; gap: 10px; }

.dsdc-inline .dsdc-input:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsdc-inline .dsdc-input-actions { display: flex; }
.dsdc-inline .dsdc-btn { box-sizing: border-box; flex: none; height: 30px; min-width: 52px; padding: 0 12px;
  border-radius: 999px; border: 1px solid rgba(27,26,23,.12); background: rgba(255,255,255,.9);
  color: var(--dsd-text-1); font: inherit; font-size: 12px; line-height: 1; cursor: pointer;
  transition: background .16s ease, transform .16s ease; }
.dsdc-inline .dsdc-btn[data-primary="true"] { background: #1B1A17; border-color: #1B1A17; color: #fff; }
.dsdc-inline .dsdc-btn:disabled { opacity: .45; cursor: not-allowed; }
.dsdc-inline .dsdc-error { margin: 0; font-size: 12px; color: var(--dsd-danger); }
/* 新建：右栏内联表单是默认形态；遮罩弹窗变体保留同一张卡片 */
.dsd-new-panel { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dsd-new-panel .dsd-new-card { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.dsd-new-overlay { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 24px;
  background: var(--dsd-overlay); backdrop-filter: blur(10px) saturate(130%); }
.dsd-new-overlay .dsd-new-card { width: min(760px, 94vw); max-height: 88vh; overflow: auto; padding: 20px;
  border-radius: 16px; background: var(--dsd-surface); box-shadow: var(--dsd-shadow-lg); }
.dsd-new-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dsd-new-tabs { display: flex; gap: 6px; flex-wrap: wrap; border-bottom: 1px solid var(--dsd-border); padding-bottom: 8px; }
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
.dsd-set2 { width: min(900px, 94vw); height: min(760px, 88vh); min-height: 0; display: flex; flex-direction: column; overflow: hidden;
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
.dsd-set2-row-value { min-width: 0; max-width: 72%; text-align: right; overflow-wrap: anywhere; }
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
  /* 只有展开态收窄；窄轨已经是 56px，不能被这条断点拉宽。 */
  .dsd-nav[data-mode="expanded"] { width: 176px; flex-basis: 176px; }
  .dsd-search { width: 180px; }
  .dsd-grid[data-cols="4"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 980px) {
  /* 屏幕不够宽时，连展开态也降级成图标轨；与 data-mode=rail 同款视觉。 */
  .dsd-nav { width: 56px; flex-basis: 56px; padding: 14px 8px; overflow: visible; }
  .dsd-nav-head, .dsd-nav-group-label, .dsd-nav-foot, .dsd-nav-pill { display: none; }
  .dsd-nav-item { justify-content: center; padding: 0; gap: 0; }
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
.dsd-set2-path { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dsd-set2-path input { flex: 1; min-width: 0; }
.dsd-set2-path .dsd-btn { flex: none; padding: 6px 10px; font-size: 12px; }
.dsd-set2-check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsd-text-2); }
.dsd-set2-check input { accent-color: #1B1A17; }
.dsd-set2-actions { display: flex; gap: 8px; flex-wrap: wrap; }
/* P22 模型调用：状态灯、三步进度、能力行、代码块与结果面板，沿用同一套玻璃边框。 */
.dsd-bridge-page { display: flex; flex-direction: column; gap: 14px; }
.dsd-bridge-top { display: flex; align-items: center; gap: 10px; }
.dsd-bridge-top h2 { flex: 1; margin: 0; font-size: 15px; }
.dsd-bridge-toast { font-size: 12px; padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(255,255,255,.9);
  background: rgba(255,255,255,.72); box-shadow: inset 0 1px 0 #fff; }
.dsd-bridge-toast[data-tone="ok"] { color: var(--dsd-success); }
.dsd-bridge-toast[data-tone="bad"] { color: #b42318; }
.dsd-bridge-toast[data-tone="warn"] { color: var(--dsd-warn); }
.dsd-bridge-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; flex: none; background: #c9c7c1; }
.dsd-bridge-dot[data-tone="warm"] { background: #d99a2b; }
.dsd-bridge-dot[data-tone="ok"] { background: #2f9e68; box-shadow: 0 0 0 3px rgba(47,158,104,.14); }
.dsd-bridge-dot[data-tone="warn"] { background: #c98a13; }
.dsd-bridge-dot[data-tone="bad"] { background: #c0392b; box-shadow: 0 0 0 3px rgba(192,57,43,.14); }
.dsd-bridge-card-head { display: flex; align-items: center; gap: 10px; }
.dsd-bridge-card-text { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
.dsd-bridge-card-text strong { font-size: 13px; }
.dsd-bridge-card-text span { font-size: 11px; color: var(--dsd-text-4); }
.dsd-bridge-head { display: flex; align-items: center; gap: 8px; }
.dsd-bridge-head h3 { flex: 1; }
.dsd-bridge-switch { padding: 5px 12px; font-size: 12px; border-radius: 999px; }
.dsd-bridge-switch[data-on="true"] { background: rgba(58,56,50,.92); border-color: rgba(58,56,50,.95); color: #fff; }
.dsd-bridge-steps { display: flex; flex-wrap: wrap; gap: 6px; }
.dsd-bridge-step { font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid rgba(27,26,23,.08);
  background: rgba(255,255,255,.5); color: var(--dsd-text-4); }
.dsd-bridge-step[data-done="true"] { color: var(--dsd-text-1); border-color: rgba(27,26,23,.18); background: rgba(255,255,255,.9); }
.dsd-bridge-step-static { color: var(--dsd-text-3); }
.dsd-bridge-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dsd-bridge-probe { font-size: 11px; }
.dsd-bridge-probe[data-tone="ok"] { color: var(--dsd-success); }
.dsd-bridge-probe[data-tone="bad"] { color: #b42318; }
.dsd-bridge-probe[data-tone="warn"] { color: var(--dsd-warn); }
.dsd-bridge-checks { display: flex; flex-wrap: wrap; gap: 8px; }
.dsd-bridge-check { font-size: 11px; color: var(--dsd-text-4); }
.dsd-bridge-check[data-pass="true"] { color: var(--dsd-success); }
.dsd-bridge-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dsd-bridge-tool { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 4px 10px;
  padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(27,26,23,.07); background: rgba(255,255,255,.55); }
.dsd-bridge-tool[data-on="false"] { opacity: .62; }
.dsd-bridge-tool-main { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.dsd-bridge-tool-title { font-size: 13px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-bridge-tool-id { font-size: 11px; color: var(--dsd-text-4); }
.dsd-bridge-tool-risk { font-size: 10px; padding: 1px 6px; border-radius: 999px; border: 1px solid rgba(27,26,23,.12); }
.dsd-bridge-tool-risk[data-risk="write"] { color: #8a4b00; border-color: rgba(138,75,0,.28); background: rgba(255,244,229,.7); }
.dsd-bridge-tool-summary { grid-column: 1; font-size: 11px; color: var(--dsd-text-4); }
.dsd-bridge-tool-note { grid-column: 1; font-size: 11px; color: var(--dsd-warn); }
.dsd-bridge-tool .dsd-bridge-switch { grid-column: 2; grid-row: 1 / span 2; }
.dsd-bridge-code { margin: 0; max-height: 180px; overflow: auto; padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(27,26,23,.06); background: rgba(27,26,23,.04); color: var(--dsd-text-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; line-height: 1.55; white-space: pre-wrap; word-break: break-all; }
.dsd-bridge-form { display: flex; flex-direction: column; gap: 8px; }
.dsd-bridge-warn { color: var(--dsd-warn); }
.dsd-bridge-result { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: 12px;
  border: 1px solid rgba(27,26,23,.08); background: rgba(255,255,255,.7); }
.dsd-bridge-result[data-tone="ok"] { border-color: rgba(47,158,104,.28); }
.dsd-bridge-result[data-tone="bad"] { border-color: rgba(192,57,43,.26); }
.dsd-bridge-result-head { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.dsd-bridge-result-head span { color: var(--dsd-text-4); }
.dsd-bridge-code-tag { margin-left: auto; padding: 2px 7px; border-radius: 6px; background: rgba(27,26,23,.06);
  font-family: ui-monospace, monospace; font-size: 11px; }
.dsd-bridge-hint { margin: 0; font-size: 11px; color: var(--dsd-text-3); }
.dsd-bridge-sessions, .dsd-bridge-calls { display: flex; flex-direction: column; gap: 6px; }
.dsd-bridge-session, .dsd-bridge-call { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 10px;
  border: 1px solid rgba(27,26,23,.06); background: rgba(255,255,255,.55); font-size: 11px; }
.dsd-bridge-session-pid { font-family: ui-monospace, monospace; color: var(--dsd-text-1); }
.dsd-bridge-session-state { padding: 1px 7px; border-radius: 999px; background: rgba(47,158,104,.12); color: #1f6d49; }
.dsd-bridge-session-state[data-state="stale"], .dsd-bridge-session-state[data-state="lagging"] { background: rgba(201,138,19,.14); color: #7a5300; }
.dsd-bridge-session-state[data-state="foreign"], .dsd-bridge-session-state[data-state="stopping"] { background: rgba(27,26,23,.07); color: var(--dsd-text-3); }
.dsd-bridge-session-meta, .dsd-bridge-session-epoch { color: var(--dsd-text-4); }
.dsd-bridge-session-epoch { font-family: ui-monospace, monospace; }
.dsd-bridge-session .dsd-btn { margin-left: auto; padding: 3px 9px; font-size: 11px; }
.dsd-bridge-call-time { font-family: ui-monospace, monospace; color: var(--dsd-text-3); }
.dsd-bridge-call-tool { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-bridge-call-meta { color: var(--dsd-text-4); }
.dsd-bridge-call-code { min-width: 46px; text-align: right; color: var(--dsd-success); }
.dsd-bridge-call[data-ok="false"] .dsd-bridge-call-code { color: #b42318; }
.dsd-bridge-path { max-width: 60%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }
`