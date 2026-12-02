/**
 * 样式：token 只在这里落地一次，页面只引用 `--dsd-*`。
 *
 * 版式是"应用内导航"：左侧 204 页面导航 + 56 顶栏 + 内容区；
 * 宿主左栏是全局插件入口，两者不混用。
 */

export const CSS = `
.dsd-root {
  --dsd-bg: #F5F5F7; --dsd-paper: #FBFAF7; --dsd-surface: #FFFFFF; --dsd-surface-2: #F3F4F7;
  --dsd-text-1: #0B0B0C; --dsd-text-2: #3A3A3F; --dsd-text-3: #6B6B73; --dsd-text-4: #A6A6AE;
  --dsd-line: #E7E7EC; --dsd-line-strong: #CFCFD6; --dsd-accent: #2F6BFF;
  --dsd-accent-2: #7A5CFF; --dsd-accent-weak: rgba(47,107,255,.10); --dsd-success: #16A34A;
  --dsd-warn: #D97706; --dsd-danger: #DC2626; --dsd-overlay: rgba(8,8,12,.42);
  --dsd-shadow-sm: 0 1px 2px rgba(0,0,0,.05); --dsd-shadow-md: 0 10px 28px rgba(0,0,0,.08);
  --dsd-shadow-lg: 0 18px 48px rgba(0,0,0,.12);
  --dsd-font: Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --dsd-mono: ui-monospace, "SFMono-Regular", Consolas, monospace;
  height: 100%; display: flex; position: relative; overflow: hidden;
  background: var(--dsd-bg); color: var(--dsd-text-1); font: 14px/1.6 var(--dsd-font);
}
.dsd-root *, .dsd-root *::before, .dsd-root *::after { box-sizing: border-box; }
.dsd-root a { color: inherit; text-decoration: none; }
.dsd-layout { display: flex; flex: 1; min-width: 0; min-height: 0; }
.dsd-nav { width: 204px; flex: 0 0 204px; display: flex; flex-direction: column; padding: 14px 10px 10px;
  background: var(--dsd-surface); border-right: 1px solid var(--dsd-line); overflow-y: auto; }
.dsd-nav-head { display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 10px; margin-bottom: 6px; }
.dsd-nav-mark { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px;
  background: linear-gradient(135deg, var(--dsd-accent), var(--dsd-accent-2)); color: #FFFFFF; font-size: 12px; }
.dsd-nav-title { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.dsd-nav-group { display: flex; flex-direction: column; gap: 3px; margin-top: 16px; }
.dsd-nav-group > span { padding: 0 10px 6px; font-size: 11px; letter-spacing: .08em; color: var(--dsd-text-4); }
.dsd-nav-item { display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px;
  border: 0; border-radius: 8px; background: transparent; color: var(--dsd-text-2); font: inherit;
  font-size: 13px; text-align: left; cursor: pointer; transition: background 120ms ease-out, color 120ms ease-out; }
.dsd-nav-item:hover { background: var(--dsd-bg); color: var(--dsd-text-1); }
.dsd-nav-item[data-active="true"] { background: var(--dsd-accent-weak); color: var(--dsd-text-1);
  font-weight: 500; box-shadow: inset 2px 0 0 var(--dsd-accent); }
.dsd-nav-item:focus-visible { outline: 2px solid var(--dsd-accent); outline-offset: 1px; }
.dsd-nav-icon { display: inline-flex; color: var(--dsd-text-3); }
.dsd-nav-item[data-active="true"] .dsd-nav-icon { color: var(--dsd-accent); }
.dsd-nav-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsd-nav-foot { margin-top: auto; padding: 14px 10px 4px; font: 11px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dsd-top { height: 56px; flex: 0 0 56px; display: flex; align-items: center; gap: 16px; padding: 0 20px;
  background: var(--dsd-surface); border-bottom: 1px solid var(--dsd-line); position: relative; z-index: 5; }
.dsd-top-title { font-size: 16px; font-weight: 600; letter-spacing: -.01em; white-space: nowrap; }
.dsd-tabs { display: flex; gap: 2px; padding: 3px; background: var(--dsd-bg); border-radius: 999px; }
.dsd-tab { height: 27px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent;
  color: var(--dsd-text-3); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.dsd-tab:hover { color: var(--dsd-text-1); }
.dsd-tab[data-active="true"] { background: var(--dsd-surface); color: var(--dsd-text-1); box-shadow: var(--dsd-shadow-sm); }
.dsd-tab:focus-visible { outline: 2px solid var(--dsd-accent); outline-offset: 1px; }
.dsd-top-spacer { flex: 1; }
.dsd-top-actions { display: flex; align-items: center; gap: 8px; }
.dsd-search { width: 240px; height: 30px; padding: 0 12px; border: 1px solid var(--dsd-line); border-radius: 8px;
  background: var(--dsd-bg); color: var(--dsd-text-2); font: inherit; font-size: 12.5px; }
.dsd-search:focus { outline: 2px solid var(--dsd-accent); outline-offset: 1px; background: var(--dsd-surface); }
.dsd-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border: 1px solid var(--dsd-line); border-radius: 999px; background: var(--dsd-surface);
  font-size: 12px; color: var(--dsd-text-2); white-space: nowrap; }
.dsd-chip-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsd-success); }
.dsd-chip[data-on="false"] { color: var(--dsd-danger); border-color: rgba(220,38,38,.35); }
.dsd-chip[data-on="false"] .dsd-chip-dot { background: var(--dsd-danger); }
.dsd-icon-btn { width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--dsd-line);
  border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text-3); cursor: pointer; }
.dsd-icon-btn:disabled { cursor: not-allowed; color: var(--dsd-text-4); }
.dsd-scroll { flex: 1; overflow-y: auto; min-height: 0;
  background: radial-gradient(900px 420px at 12% -8%, rgba(47,107,255,.06), transparent 60%),
    radial-gradient(700px 380px at 96% 0%, rgba(122,92,255,.05), transparent 62%), var(--dsd-bg); }
.dsd-home { min-height: 100%; display: flex; align-items: flex-start; justify-content: center; padding: 7vh 32px 72px; position: relative; }
.dsd-home-aura { position: absolute; width: 560px; height: 560px; top: -180px; left: 4%;
  background: radial-gradient(closest-side, rgba(47,107,255,.10), transparent 70%); pointer-events: none; }
.dsd-home-inner { position: relative; width: 100%; max-width: 760px; margin-top: 4vh; }
.dsd-kicker { margin: 0; font: 11px/1.4 var(--dsd-mono); letter-spacing: .16em; color: var(--dsd-text-4); }
.dsd-home-title { margin: 14px 0 0; font-size: 38px; line-height: 1.15; font-weight: 600; letter-spacing: -.025em; }
.dsd-home-sub { margin: 10px 0 0; font-size: 14px; color: var(--dsd-text-3); }
.dsd-notice { display: flex; align-items: center; gap: 8px; margin-top: 18px; font-size: 12.5px; color: var(--dsd-text-3); }
.dsd-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsd-warn); flex: none; }
.dsd-link { border: 0; background: transparent; color: var(--dsd-accent); cursor: pointer; font: inherit; font-size: 12.5px; padding: 0; }
.dsd-link:disabled { color: var(--dsd-text-4); cursor: not-allowed; }
.dsd-notice .dsd-link { margin-left: 2px; }
.dsd-notice .dsd-link:disabled { text-decoration: underline; text-decoration-style: dotted; }
.dsd-composer { margin-top: 24px; padding: 14px 14px 10px; background: var(--dsd-surface);
  border: 1px solid var(--dsd-line-strong); border-radius: 14px; box-shadow: var(--dsd-shadow-md);
  transition: border-color 140ms ease-out, box-shadow 140ms ease-out; }
.dsd-composer:focus-within { border-color: var(--dsd-accent); box-shadow: 0 0 0 3px var(--dsd-accent-weak), var(--dsd-shadow-md); }
.dsd-composer[data-ready="false"] { background: var(--dsd-surface); }
.dsd-input { width: 100%; min-height: 96px; padding: 2px; border: 0; resize: none; background: transparent;
  color: var(--dsd-text-1); font: 15px/1.65 var(--dsd-font); }
.dsd-input::placeholder { color: var(--dsd-text-4); }
.dsd-input:focus { outline: none; }
.dsd-composer-foot { display: flex; align-items: center; gap: 6px; padding-top: 8px; }
.dsd-tool { height: 26px; padding: 0 8px; border: 0; border-radius: 6px; background: var(--dsd-bg);
  color: var(--dsd-text-3); font: inherit; font-size: 12px; cursor: pointer; }
.dsd-tool:disabled { cursor: not-allowed; opacity: .72; }
.dsd-mode { margin-left: 2px; font-size: 12px; color: var(--dsd-text-4); }
.dsd-send { margin-left: auto; height: 32px; padding: 0 16px; border: 0; border-radius: 8px;
  background: var(--dsd-accent); color: #FFFFFF; font-size: 13px; font-weight: 500; cursor: pointer;
  box-shadow: 0 4px 12px rgba(47,107,255,.24); }
.dsd-send[data-on="false"] { background: var(--dsd-line-strong); box-shadow: none; }
.dsd-send:disabled { cursor: not-allowed; opacity: .55; }
.dsd-prompts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.dsd-prompt { height: 30px; padding: 0 12px; border: 1px solid var(--dsd-line); border-radius: 999px;
  background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; font-size: 12.5px; cursor: pointer; }
.dsd-prompt:hover { border-color: var(--dsd-line-strong); color: var(--dsd-text-1); }
.dsd-prompt:focus-visible { outline: 2px solid var(--dsd-accent); outline-offset: 1px; }
.dsd-home-pending { margin: 18px 0 0; font-size: 12px; color: var(--dsd-text-4); }
.dsd-keys { margin: 6px 0 0; font: 11px/1.6 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-page { max-width: 1120px; margin: 0 auto; padding: 28px 28px 64px; }
.dsd-page-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.dsd-page-head h1 { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -.02em; }
.dsd-page-head p { margin: 6px 0 0; flex-basis: 100%; font-size: 13px; color: var(--dsd-text-3); }
.dsd-badge-inline { font-size: 11px; color: var(--dsd-text-4); border: 1px dashed var(--dsd-line-strong);
  border-radius: 999px; padding: 2px 8px; }
.dsd-count { display: block; margin-top: 10px; font: 11px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-grid { display: grid; gap: 16px; margin-top: 20px; }
.dsd-grid[data-cols="4"] { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.dsd-grid > div { min-width: 0; }
.dsd-work { display: block; width: 100%; padding: 0; border: 1px solid var(--dsd-line); border-radius: 12px; background: var(--dsd-surface);
  overflow: hidden; text-align: left; font: inherit; color: inherit; cursor: pointer;
  transition: transform 140ms ease-out, box-shadow 140ms ease-out, border-color 140ms ease-out; }
.dsd-work:hover { transform: translateY(-2px); border-color: var(--dsd-line-strong); box-shadow: var(--dsd-shadow-md); }
.dsd-work:focus-visible { outline: 2px solid var(--dsd-accent); outline-offset: 1px; }
.dsd-cover { position: relative; aspect-ratio: 16 / 10; background: linear-gradient(160deg, #F8FAFF, #EFF2F9 70%, #E9EDF6);
  border-bottom: 1px solid var(--dsd-line); }
.dsd-cover-glyph { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dsd-accent); opacity: .18; }
.dsd-cover-tag { position: absolute; top: 10px; left: 10px; height: 20px; padding: 0 8px; display: inline-flex;
  align-items: center; border-radius: 999px; background: var(--dsd-surface); font-size: 10.5px; color: var(--dsd-text-3);
  box-shadow: var(--dsd-shadow-sm); }
.dsd-work-body { padding: 10px 12px 12px; }
.dsd-work-title { margin: 0; font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsd-work-meta { margin: 3px 0 0; font-size: 12px; color: var(--dsd-text-3); }
.dsd-work-skeleton { border: 1px solid var(--dsd-line); border-radius: 14px; overflow: hidden; background: var(--dsd-surface); }
.dsd-work-skeleton-cover { aspect-ratio: 16 / 10; background: var(--dsd-surface-2); }
.dsd-work-skeleton-line { height: 12px; margin: 12px; border-radius: 6px; background: var(--dsd-surface-2); width: 55%; }
.dsd-empty { margin-top: 20px; padding: 56px 24px; border: 1px dashed var(--dsd-line-strong); border-radius: 16px;
  text-align: center; background: rgba(255,255,255,.6); }
.dsd-empty-mark { width: 44px; height: 44px; margin: 0 auto 12px; display: grid; place-items: center;
  border-radius: 12px; border: 1px solid var(--dsd-line); color: var(--dsd-accent); font-size: 18px;
  background: var(--dsd-surface); }
.dsd-empty h3 { margin: 0; font-size: 18px; font-weight: 600; }
.dsd-empty p { margin: 8px auto 0; max-width: 420px; font-size: 13px; color: var(--dsd-text-3); }
.dsd-empty .dsd-link { margin-top: 14px; }
.dsd-cta { margin-top: 18px; height: 34px; padding: 0 16px; border: 0; border-radius: 8px;
  background: var(--dsd-accent); color: #FFFFFF; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
.dsd-stage-visual { position: relative; margin-top: 24px; padding: 18px; border: 1px solid var(--dsd-line);
  border-radius: 16px; background: var(--dsd-surface); box-shadow: var(--dsd-shadow-sm); }
.dsd-stage-frame { border: 1px solid var(--dsd-line); border-radius: 10px; overflow: hidden; background: var(--dsd-paper); }
.dsd-stage-visual[data-page="ppt"] .dsd-stage-frame,
.dsd-stage-visual[data-page="page"] .dsd-stage-frame { aspect-ratio: 16 / 9; }
.dsd-stage-visual[data-page="card"] .dsd-stage-frame { aspect-ratio: 3 / 4; width: 210px; margin: 0 auto; }
.dsd-stage-visual[data-page="text"] .dsd-stage-frame { min-height: 160px; }
.dsd-stage-bar { height: 26px; border-bottom: 1px solid var(--dsd-line); background: var(--dsd-surface); }
.dsd-stage-lines { height: calc(100% - 26px); margin: 18px; border-radius: 6px;
  background-image: repeating-linear-gradient(180deg, transparent 0 16px, var(--dsd-line) 16px 17px); }
.dsd-badge-solid { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  display: inline-flex; align-items: center; height: 28px; padding: 0 14px; border-radius: 999px;
  background: var(--dsd-surface); border: 1px solid var(--dsd-line); box-shadow: var(--dsd-shadow-sm);
  font-size: 12px; color: var(--dsd-text-3); pointer-events: none; z-index: 1; }
.dsd-stage-body { margin: 18px 0 0; font-size: 14px; color: var(--dsd-text-2); }
.dsd-stage-note { margin: 6px 0 0; font-size: 12.5px; color: var(--dsd-text-4); }
.dsd-page-stage { max-width: 880px; }
.dsd-overlay { position: absolute; inset: 0; z-index: 40; display: grid; place-items: center; background: var(--dsd-overlay); }
.dsd-dialog { width: 360px; padding: 24px; border-radius: 14px; background: var(--dsd-surface);
  box-shadow: var(--dsd-shadow-lg); text-align: center; }
.dsd-dialog h2 { margin: 0; font-size: 18px; font-weight: 600; }
.dsd-dialog p { margin: 8px 0 0; font-size: 13px; color: var(--dsd-text-3); }
.dsd-dialog button { margin-top: 16px; height: 32px; padding: 0 14px; border: 1px solid var(--dsd-line);
  border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; cursor: pointer; }
@media (max-width: 1180px) {
  .dsd-nav { width: 176px; flex-basis: 176px; }
  .dsd-search { width: 180px; }
  .dsd-grid[data-cols="4"] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 980px) {
  .dsd-nav { width: 56px; flex-basis: 56px; padding: 14px 8px; }
  .dsd-nav-head .dsd-nav-title, .dsd-nav-group > span, .dsd-nav-label, .dsd-nav-foot { display: none; }
  .dsd-nav-item { justify-content: center; padding: 0; }
  .dsd-nav-mark { display: none; }
  .dsd-grid[data-cols="4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsd-home-title { font-size: 30px; }
}
@media (prefers-reduced-motion: reduce) { .dsd-root * { transition: none !important; } }
`
