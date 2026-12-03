/**
 * 样式：token 只在这里落地一次，页面只引用 `--dsd-*`。
 *
 * 版式是"应用内导航"：左侧 204 页面导航 + 56 顶栏 + 内容区；
 * 宿主左栏是全局插件入口，两者不混用。
 *
 * 色板：暖白单色（warm monochrome）。
 * 页面 `#FDFCFB`、侧栏 `#FAF9F7`、卡片 `#FFFFFF`、线 `#EAE7E2`、墨 `#1B1A17`。
 * 蓝色只用于焦点环，不做装饰；禁止渐变、光晕、卡片悬浮投影。
 */

export const CSS = `
.dsd-root {
  --dsd-bg: #FDFCFB; --dsd-rail: #FAF9F7; --dsd-paper: #FAF9F7;
  --dsd-surface: #FFFFFF; --dsd-surface-2: #F4F3F0; --dsd-hover: #F4F3F0;
  --dsd-text-1: #1B1A17; --dsd-text-2: #3B3934; --dsd-text-3: #706B64; --dsd-text-4: #767068;
  --dsd-line: #EAE7E2; --dsd-line-strong: #DCD8D1; --dsd-accent: #1B1A17;
  --dsd-accent-2: #1B1A17; --dsd-accent-weak: rgba(27,26,23,.05); --dsd-focus: #2F5BFF;
  --dsd-success: #16A34A;
  --dsd-warn: #D97706; --dsd-danger: #DC2626; --dsd-overlay: rgba(8,8,12,.42);
  --dsd-surface-3: #EFEDE9; --dsd-danger-line: #F3C9C4; --dsd-danger-bg: #FDF4F3;
  --dsd-shadow-sm: none; --dsd-shadow-md: none; --dsd-shadow-lg: 0 18px 48px rgba(0,0,0,.12);
  --dsd-font: Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  --dsd-mono: ui-monospace, "SFMono-Regular", Consolas, monospace;
  --dsd-dur-page: 360ms; --dsd-dur-panel: 280ms; --dsd-dur-pill: 280ms;
  --dsd-dur-screen: 180ms; --dsd-dur-nudge: 150ms; --dsd-dur-fade: 150ms; --dsd-stagger: 30ms;
  --dsd-ease-expand: cubic-bezier(.32,.72,0,1); --dsd-ease-screen: ease-in-out;
  height: 100%; display: flex; position: relative; overflow: hidden;
  background: var(--dsd-bg); color: var(--dsd-text-1); font: 14px/1.6 var(--dsd-font);
}
.dsd-root *, .dsd-root *::before, .dsd-root *::after { box-sizing: border-box; }
.dsd-root a { color: inherit; text-decoration: none; }
.dsd-layout { display: flex; flex: 1; min-width: 0; min-height: 0; }
.dsd-nav { width: 204px; flex: 0 0 204px; display: flex; flex-direction: column; padding: 14px 10px 10px;
  background: var(--dsd-rail); border-right: 1px solid var(--dsd-line); overflow-y: auto; }
.dsd-nav-head { display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 10px; margin-bottom: 6px; }
.dsd-nav-mark { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px;
  background: var(--dsd-accent); color: #FFFFFF; font-size: 12px; }
.dsd-nav-title { font-size: 15px; font-weight: 600; letter-spacing: -.01em; }
.dsd-nav-group { position: relative; display: flex; flex-direction: column; gap: 3px; margin-top: 16px; }
.dsd-nav-group-label { position: relative; z-index: 1; padding: 0 10px 6px; font-size: 11px; letter-spacing: .08em; color: var(--dsd-text-4); }
.dsd-nav-group > .dsd-nav-pill { position: absolute; left: 0; top: 0; z-index: 0; width: 0; height: 34px; padding: 0;
  border-radius: 8px; visibility: hidden; background: var(--dsd-hover);
  box-shadow: inset 2px 0 0 rgba(27,26,23,.18); pointer-events: none;
  transition: transform var(--dsd-dur-pill) var(--dsd-ease-expand), width var(--dsd-dur-pill) var(--dsd-ease-expand),
    height var(--dsd-dur-pill) var(--dsd-ease-expand); }
.dsd-nav-item { position: relative; z-index: 1; display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px;
  border: 0; border-radius: 8px; background: transparent; color: var(--dsd-text-2); font: inherit;
  font-size: 13px; text-align: left; cursor: pointer;
  transition: color var(--dsd-dur-nudge) ease-out; }
.dsd-nav-item:hover { background: transparent; color: var(--dsd-text-1); }
.dsd-nav-item[data-active="true"] { background: transparent; color: var(--dsd-text-1); font-weight: 600; box-shadow: none; }
.dsd-nav-item:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsd-nav-icon { display: inline-flex; color: var(--dsd-text-3); }
.dsd-nav-item[data-active="true"] .dsd-nav-icon { color: var(--dsd-text-1); }
.dsd-nav-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsd-nav-foot { margin-top: auto; padding: 14px 10px 4px; font: 11px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.dsd-top { height: 56px; flex: 0 0 56px; display: flex; align-items: center; gap: 16px; padding: 0 20px;
  background: var(--dsd-surface); border-bottom: 1px solid var(--dsd-line); position: relative; z-index: 5; }
.dsd-top-title { font-size: 16px; font-weight: 600; letter-spacing: -.01em; white-space: nowrap; }
.dsd-tabs { position: relative; display: flex; gap: 2px; padding: 0; background: transparent; border-radius: 0; }
.dsd-tab-pill { position: absolute; bottom: 0; left: 0; z-index: 0; width: 0; height: 2px; background: var(--dsd-accent);
  visibility: hidden; pointer-events: none; transition: transform var(--dsd-dur-pill) var(--dsd-ease-expand), width var(--dsd-dur-pill) var(--dsd-ease-expand); }
.dsd-tab { position: relative; z-index: 1; height: 27px; padding: 0 12px; border: 0; border-radius: 0; background: transparent;
  color: var(--dsd-text-3); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap;
  transition: color var(--dsd-dur-nudge) ease-out; }
.dsd-tab:hover { color: var(--dsd-text-1); }
.dsd-tab[data-active="true"] { background: transparent; color: var(--dsd-text-1); box-shadow: none; }
.dsd-tab:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsd-top-spacer { flex: 1; }
.dsd-top-actions { display: flex; align-items: center; gap: 8px; }
.dsd-search { width: 240px; height: 30px; padding: 0 12px; border: 1px solid var(--dsd-line); border-radius: 8px;
  background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; font-size: 12.5px; }
.dsd-search:focus { outline: 2px solid var(--dsd-focus); outline-offset: 1px; background: var(--dsd-surface); }
.dsd-chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border: 1px solid var(--dsd-line); border-radius: 999px; background: var(--dsd-surface);
  font-size: 12px; color: var(--dsd-text-2); white-space: nowrap; }
.dsd-chip-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsd-success); }
.dsd-chip[data-on="false"] { color: var(--dsd-danger); border-color: rgba(220,38,38,.35); }
.dsd-chip[data-on="false"] .dsd-chip-dot { background: var(--dsd-danger); }
.dsd-icon-btn { width: 30px; height: 30px; display: grid; place-items: center; border: 1px solid var(--dsd-line);
  border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text-3); cursor: pointer; }
.dsd-icon-btn:disabled { cursor: not-allowed; color: var(--dsd-text-4); }
.dsd-scroll { flex: 1; overflow-y: auto; min-height: 0; background: var(--dsd-bg); }
.dsd-home { min-height: 100%; display: flex; align-items: flex-start; justify-content: center; padding: 7vh 32px 72px; position: relative; }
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
  border: 1px solid var(--dsd-line-strong); border-radius: 14px;
  transition: border-color 140ms ease-out, box-shadow 140ms ease-out; }
.dsd-composer:focus-within { border-color: var(--dsd-accent); box-shadow: 0 0 0 2px rgba(47,91,255,.16); }
.dsd-composer[data-ready="false"] { background: var(--dsd-surface); }
.dsd-input { width: 100%; min-height: 96px; padding: 2px; border: 0; resize: none; background: transparent;
  color: var(--dsd-text-1); font: 15px/1.65 var(--dsd-font); }
.dsd-input::placeholder { color: var(--dsd-text-4); }
.dsd-input:focus { outline: none; }
.dsd-composer-foot { display: flex; align-items: center; gap: 6px; padding-top: 8px; }
.dsd-tool { height: 26px; padding: 0 8px; border: 0; border-radius: 6px; background: transparent;
  color: var(--dsd-text-3); font: inherit; font-size: 12px; cursor: pointer; }
.dsd-tool:disabled { cursor: not-allowed; opacity: .72; }
.dsd-mode { margin-left: 2px; font-size: 12px; color: var(--dsd-text-4); }
.dsd-send { margin-left: auto; height: 32px; padding: 0 16px; border: 0; border-radius: 8px;
  background: var(--dsd-accent); color: #FFFFFF; font-size: 13px; font-weight: 500; cursor: pointer; }
.dsd-send[data-on="false"] { background: var(--dsd-line-strong); }
.dsd-send:disabled { cursor: not-allowed; opacity: .55; }
.dsd-prompts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.dsd-prompt { height: 30px; padding: 0 12px; border: 1px solid var(--dsd-line); border-radius: 999px;
  background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; font-size: 12.5px; cursor: pointer;
  transition: border-color 120ms ease-out, color 120ms ease-out; }
.dsd-prompt:hover { border-color: var(--dsd-line-strong); color: var(--dsd-text-1); }
.dsd-prompt:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsd-home-pending { margin: 18px 0 0; font-size: 12px; color: var(--dsd-text-4); }
.dsd-keys { margin: 6px 0 0; font: 11px/1.6 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-chat { height: 100%; display: flex; }
.dsd-page-enter[data-chat="true"], .dsd-page-enter[data-chat="true"] .dsd-chat { height: 100%; }
.dsd-chat-body { display: flex; flex-direction: column; width: 100%; max-width: 760px; height: 100%; margin: 0 auto; padding: 22px 24px 0; min-height: 0; }
.dsd-stream { display: flex; flex-direction: column; gap: 14px; padding-bottom: 16px; flex: 1; min-height: 0; overflow-y: auto; }
.dsd-msgs { display: flex; flex-direction: column; gap: 18px; }
.dsd-msg { margin: 0; font-size: 15px; line-height: 1.7; color: var(--dsd-text-1); max-width: 68ch; }
.dsd-msg p { margin: 0 0 10px; }
.dsd-msg p:last-child { margin-bottom: 0; }
.dsd-msg[data-role="user"] { align-self: flex-end; padding: 10px 14px; background: var(--dsd-surface-3); border: 1px solid var(--dsd-line); border-radius: 10px; color: var(--dsd-text-2); font-size: 14px; }
.dsd-msg[data-role="user"] p { margin: 0; white-space: pre-wrap; }
.dsd-typing { color: var(--dsd-text-4); font: 12px/1.6 var(--dsd-mono); letter-spacing: .04em; }
.dsd-activity { border: 1px solid var(--dsd-line); border-radius: 10px; background: var(--dsd-surface); overflow: hidden; }
.dsd-activity > summary { cursor: pointer; padding: 9px 12px; font: 12px/1.5 var(--dsd-mono); color: var(--dsd-text-3); list-style: none; }
.dsd-activity > summary::-webkit-details-marker { display: none; }
.dsd-activity > summary::before { content: "▸ "; color: var(--dsd-text-4); }
.dsd-activity[open] > summary::before { content: "▾ "; }
.dsd-act-list { border-top: 1px solid var(--dsd-line); padding: 6px 12px 10px; }
.dsd-act { display: flex; gap: 10px; align-items: baseline; padding: 4px 0; font-size: 12.5px; color: var(--dsd-text-3); }
.dsd-act-kind { flex: none; width: 46px; font: 10.5px/1.5 var(--dsd-mono); letter-spacing: .08em; color: var(--dsd-text-4); }
.dsd-act[data-kind="tool"] .dsd-act-label { color: var(--dsd-text-2); }
.dsd-act[data-status="running"] .dsd-act-kind { color: var(--dsd-accent); }
.dsd-act[data-status="error"] .dsd-act-kind, .dsd-act[data-status="error"] .dsd-act-label { color: var(--dsd-danger); }
.dsd-act-detail { color: var(--dsd-text-4); font: 11.5px/1.5 var(--dsd-mono); }
.dsd-plan { border: 1px solid var(--dsd-line-strong); border-radius: 12px; padding: 16px 18px; background: var(--dsd-surface); }
.dsd-plan-head h3 { margin: 4px 0 0; font-size: 17px; font-weight: 600; }
.dsd-plan-kicker { font: 10.5px/1.4 var(--dsd-mono); letter-spacing: .12em; color: var(--dsd-text-4); }
.dsd-plan-outline { margin: 12px 0 0; padding-left: 18px; color: var(--dsd-text-2); font-size: 13px; line-height: 1.8; }
.dsd-plan-foot { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
.dsd-plan-note { font-size: 12px; color: var(--dsd-text-4); }
.dsd-cta { margin-left: auto; height: 32px; padding: 0 16px; border: 0; border-radius: 8px; background: var(--dsd-accent); color: #fff; font-size: 13px; font-weight: 500; cursor: pointer; }
.dsd-cta:disabled { opacity: .55; cursor: not-allowed; }
.dsd-chat .dsd-composer { position: relative; z-index: 2; margin: 8px 0 0; flex: none; }
.dsd-composer .dsd-input { min-height: 56px; }
.dsd-file-input { display: none; }
.dsd-menu { border: 1px solid var(--dsd-line-strong); border-radius: 10px; background: var(--dsd-surface); margin-bottom: 8px; max-height: 220px; overflow-y: auto; }
.dsd-menu-item { display: flex; gap: 10px; width: 100%; align-items: baseline; padding: 8px 12px; border: 0; background: transparent; text-align: left; cursor: pointer; font: inherit; }
.dsd-menu-item:hover { background: var(--dsd-surface-2); }
.dsd-menu-name { font: 12px/1.5 var(--dsd-mono); color: var(--dsd-text-1); }
.dsd-menu-note { font-size: 12px; color: var(--dsd-text-4); }
.dsd-menu-empty { margin: 0; padding: 10px 12px; font-size: 12px; color: var(--dsd-text-4); }
.dsd-error { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--dsd-danger-line); border-radius: 8px; background: var(--dsd-danger-bg); color: var(--dsd-danger); font-size: 12.5px; }
.dsd-chat-panel { display: flex; flex-direction: column; gap: 14px; padding-bottom: 28px; }
.dsd-stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 1px; border: 1px solid var(--dsd-line); border-radius: 10px; overflow: hidden; background: var(--dsd-line); }
.dsd-stat { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; background: var(--dsd-surface); }
.dsd-stat-label { font: 10.5px/1.4 var(--dsd-mono); letter-spacing: .1em; color: var(--dsd-text-4); }
.dsd-stat strong { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.dsd-sub-head { margin: 8px 0 0; font-size: 13px; font-weight: 600; }
.dsd-muted { margin: 0; font-size: 12.5px; color: var(--dsd-text-4); }
.dsd-chat-stats { margin: 6px 0 12px; font: 11px/1.6 var(--dsd-mono); color: var(--dsd-text-4); flex: none; }
.dsd-canceled { margin: 0; font: 12px/1.6 var(--dsd-mono); color: var(--dsd-text-3); }
.dsd-turn { border: 1px solid var(--dsd-line); border-radius: 10px; background: var(--dsd-surface); padding: 12px 14px; }
.dsd-turn-head { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--dsd-text-2); padding-bottom: 8px; border-bottom: 1px solid var(--dsd-line); }
.dsd-mono { font: 11.5px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-trail-row { display: flex; gap: 10px; align-items: baseline; padding: 4px 0; font-size: 12.5px; color: var(--dsd-text-3); }
.dsd-trail-kind { flex: none; width: 46px; font: 10.5px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-trail-detail { font: 11px/1.5 var(--dsd-mono); color: var(--dsd-text-4); }
.dsd-set-overlay { position: fixed; inset: 0; z-index: 40; background: rgba(27,26,23,.18); display: flex; justify-content: flex-end; animation: dsd-fade var(--dsd-dur-fade) var(--dsd-ease-screen) both; }
.dsd-settings { width: min(380px, 92vw); height: 100%; background: var(--dsd-surface); border-left: 1px solid var(--dsd-line-strong); display: flex; flex-direction: column; animation: dsd-drawer-in var(--dsd-dur-panel) var(--dsd-ease-expand) both; }
.dsd-set-head { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px 10px; }
.dsd-set-head h2 { margin: 0; font-size: 16px; font-weight: 600; }
.dsd-set-body { overflow-y: auto; padding: 4px 20px 28px; }
.dsd-set-section { padding: 14px 0; border-bottom: 1px solid var(--dsd-line); }
.dsd-set-section h3 { margin: 0 0 8px; font: 10.5px/1.4 var(--dsd-mono); letter-spacing: .12em; color: var(--dsd-text-4); text-transform: uppercase; }
.dsd-set-row { display: flex; justify-content: space-between; gap: 16px; padding: 4px 0; font-size: 12.5px; color: var(--dsd-text-3); }
.dsd-set-row strong { color: var(--dsd-text-1); font-weight: 500; text-align: right; }
.dsd-set-action { margin-top: 16px; height: 32px; padding: 0 12px; border: 1px solid var(--dsd-line-strong); border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; font-size: 12.5px; cursor: pointer; }
@keyframes dsd-drawer-in { from { transform: translateX(18px); opacity: 0; } to { transform: none; opacity: 1; } }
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
  transition: border-color 140ms ease-out; }
.dsd-work:hover { border-color: var(--dsd-line-strong); }
.dsd-work:focus-visible { outline: 2px solid var(--dsd-focus); outline-offset: 1px; }
.dsd-cover { position: relative; aspect-ratio: 16 / 10; background: var(--dsd-surface);
  border-bottom: 1px solid var(--dsd-line); }
.dsd-cover-glyph { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dsd-accent); opacity: .12; }
.dsd-cover-tag { position: absolute; top: 10px; left: 10px; height: 20px; padding: 0 8px; display: inline-flex;
  align-items: center; border-radius: 999px; background: var(--dsd-surface); font-size: 10.5px; color: var(--dsd-text-3); }
.dsd-work-body { padding: 10px 12px 12px; }
.dsd-work-title { margin: 0; font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dsd-work-meta { margin: 3px 0 0; font-size: 12px; color: var(--dsd-text-3); }
.dsd-work-skeleton { border: 1px solid var(--dsd-line); border-radius: 14px; overflow: hidden; background: var(--dsd-surface); }
.dsd-work-skeleton-cover { aspect-ratio: 16 / 10; background: var(--dsd-surface-2); }
.dsd-work-skeleton-line { height: 12px; margin: 12px; border-radius: 6px; background: var(--dsd-surface-2); width: 55%; }
.dsd-empty { margin-top: 20px; padding: 56px 24px; border: 1px dashed var(--dsd-line-strong); border-radius: 16px;
  text-align: center; background: var(--dsd-rail); }
.dsd-empty-mark { width: 44px; height: 44px; margin: 0 auto 12px; display: grid; place-items: center;
  border-radius: 12px; border: 1px solid var(--dsd-line); color: var(--dsd-accent); font-size: 18px;
  background: var(--dsd-surface); }
.dsd-empty h3 { margin: 0; font-size: 18px; font-weight: 600; }
.dsd-empty p { margin: 8px auto 0; max-width: 420px; font-size: 13px; color: var(--dsd-text-3); }
.dsd-empty .dsd-link { margin-top: 14px; }
.dsd-cta { margin-top: 18px; height: 34px; padding: 0 16px; border: 0; border-radius: 8px;
  background: var(--dsd-accent); color: #FFFFFF; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
.dsd-stage-visual { position: relative; margin-top: 24px; padding: 18px; border: 1px solid var(--dsd-line);
  border-radius: 16px; background: var(--dsd-surface); }
.dsd-stage-frame { border: 1px solid var(--dsd-line); border-radius: 10px; overflow: hidden; background: var(--dsd-paper); }
.dsd-stage-visual[data-page="ppt"] .dsd-stage-frame,
.dsd-stage-visual[data-page="page"] .dsd-stage-frame { aspect-ratio: 16 / 9; }
.dsd-stage-visual[data-page="card"] .dsd-stage-frame { aspect-ratio: 3 / 4; width: 210px; margin: 0 auto; }
.dsd-stage-visual[data-page="text"] .dsd-stage-frame { min-height: 160px; }
.dsd-stage-bar { height: 26px; border-bottom: 1px solid var(--dsd-line); background: var(--dsd-surface); }
.dsd-stage-lines { height: calc(100% - 26px); margin: 18px; border-radius: 6px;
  background: var(--dsd-surface-2); }
.dsd-badge-solid { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  display: inline-flex; align-items: center; height: 28px; padding: 0 14px; border-radius: 999px;
  background: var(--dsd-surface); border: 1px solid var(--dsd-line);
  font-size: 12px; color: var(--dsd-text-3); pointer-events: none; z-index: 1; }
.dsd-stage-body { margin: 18px 0 0; font-size: 14px; color: var(--dsd-text-2); }
.dsd-stage-note { margin: 6px 0 0; font-size: 12.5px; color: var(--dsd-text-4); }
.dsd-page-stage { max-width: 880px; }
.dsd-canvas-stage { display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 10px; height: calc(100vh - 168px); min-height: 520px; }
.dsd-canvas-bar { display: flex; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--dsd-line); }
.dsd-canvas-title { font-size: 13px; color: var(--dsd-text-2); }
.dsd-canvas-bar .dsd-btn-quiet { margin-left: auto; }
.dsd-canvas-frame { flex: 1 1 auto; width: 100%; height: 100%; min-height: 0; border: 1px solid var(--dsd-line); border-radius: 12px; background: var(--dsd-surface); }
.dsd-settings-tab { display: grid; gap: 20px; max-width: 560px; padding: 4px 2px 32px; }
.dsd-settings-title { margin: 0; font-size: 15px; font-weight: 600; }
.dsd-settings-group { display: grid; gap: 10px; padding-top: 14px; border-top: 1px solid var(--dsd-line); }
.dsd-settings-group h4 { margin: 0; font-size: 12.5px; font-weight: 600; letter-spacing: .02em; color: var(--dsd-text-3); }
.dsd-settings-row { display: grid; gap: 6px; }
.dsd-settings-label { font-size: 12.5px; color: var(--dsd-text-2); }
.dsd-settings-input, .dsd-settings-select { height: 30px; padding: 0 10px; border: 1px solid var(--dsd-line); border-radius: 8px;
  background: var(--dsd-surface); color: var(--dsd-text); font: inherit; font-size: 13px; }
.dsd-settings-hint { font-size: 11.5px; color: var(--dsd-text-4); }
.dsd-settings-note { font-size: 12px; color: var(--dsd-text-3); }
.dsd-settings-actions { display: flex; align-items: center; gap: 12px; }
.dsd-overlay { position: absolute; inset: 0; z-index: 40; display: grid; place-items: center; background: var(--dsd-overlay); }
.dsd-dialog { width: 360px; padding: 24px; border-radius: 14px; background: var(--dsd-surface);
  box-shadow: var(--dsd-shadow-lg); text-align: center; }
.dsd-dialog h2 { margin: 0; font-size: 18px; font-weight: 600; }
.dsd-dialog p { margin: 8px 0 0; font-size: 13px; color: var(--dsd-text-3); }
.dsd-dialog button { margin-top: 16px; height: 32px; padding: 0 14px; border: 1px solid var(--dsd-line);
  border-radius: 8px; background: var(--dsd-surface); color: var(--dsd-text-2); font: inherit; cursor: pointer; }
.dsd-page-enter { animation: dsd-enter var(--dsd-dur-screen) var(--dsd-ease-screen) both; }
.dsd-overlay { animation: dsd-fade var(--dsd-dur-screen) ease-out both; }
.dsd-dialog { animation: dsd-dialog-in var(--dsd-dur-panel) var(--dsd-ease-expand) both; }
@keyframes dsd-enter { from { opacity: 0; transform: translateX(6px); } to { opacity: 1; transform: none; } }
@keyframes dsd-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes dsd-dialog-in { from { opacity: 0; transform: scale(.94); } to { opacity: 1; transform: none; } }
.dsd-ppt { position: relative; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px; min-height: 560px; }
.dsd-ppt-empty { display: block; padding: 48px 0; color: var(--dsd-text-3); font-size: 14px; }
.dsd-ppt-bar { display: flex; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--dsd-line); }
.dsd-ppt-rev { font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dsd-text-3); }
.dsd-ppt-meta { font-size: 12px; color: var(--dsd-text-4); }
.dsd-ppt-meta.is-warn { color: var(--dsd-warn); }
.dsd-ppt-notice { margin-left: auto; font-size: 12px; color: var(--dsd-text-2); }
.dsd-ppt-grid { display: grid; grid-template-columns: 168px minmax(0, 1fr) 264px; gap: 16px; align-items: start; min-height: 0; }
.dsd-ppt-rail { display: flex; flex-direction: column; gap: 4px; max-height: 100%; overflow: auto; }
.dsd-ppt-rail-title { margin: 0 0 6px; font-size: 12px; color: var(--dsd-text-4); }
.dsd-ppt-thumb { display: grid; grid-template-columns: 22px minmax(0, 1fr); grid-template-rows: auto auto; gap: 2px 6px; padding: 8px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; text-align: left; cursor: pointer; }
.dsd-ppt-thumb:hover { background: var(--dsd-surface-2); }
.dsd-ppt-thumb.is-active { border-color: var(--dsd-line-strong); background: var(--dsd-surface); }
.dsd-ppt-thumb-no { grid-row: span 2; font-size: 11px; color: var(--dsd-text-4); font-variant-numeric: tabular-nums; }
.dsd-ppt-thumb-title { font-size: 13px; color: var(--dsd-text-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsd-ppt-thumb-layout { font-size: 11px; color: var(--dsd-text-4); }
.dsd-ppt-canvas { display: flex; justify-content: center; padding: 4px; outline: none; }
.dsd-ppt-canvas-inner { display: flex; flex-direction: column; gap: 14px; width: 100%; max-width: 960px; aspect-ratio: 16 / 9; padding: 40px 44px; border: 1px solid var(--dsd-line); border-radius: 10px; background: #fff; overflow: auto; }
.dsd-ppt-canvas-inner:focus-within { border-color: var(--dsd-line-strong); }
.dsd-ppt-title { border: 0; background: transparent; color: var(--dsd-text-1); font-size: 24px; font-weight: 600; line-height: 1.3; padding: 0; }
.dsd-ppt-title:focus, .dsd-ppt-body:focus { outline: 2px solid var(--dsd-focus); outline-offset: 6px; }
.dsd-ppt-body { flex: 1; border: 0; background: transparent; color: var(--dsd-text-2); font-size: 14px; line-height: 1.7; padding: 0; resize: none; }
.dsd-ppt-hint { margin: 0; font-size: 11px; color: var(--dsd-text-4); }
.dsd-ppt-side { display: flex; flex-direction: column; gap: 18px; }
.dsd-ppt-side-block { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--dsd-line); border-radius: 10px; }
.dsd-ppt-side-block h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--dsd-text-1); }
.dsd-ppt-frame { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0; border-top: 1px solid var(--dsd-line); }
.dsd-ppt-frame-name { font-size: 12px; color: var(--dsd-text-2); }
.dsd-ppt-files { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.dsd-ppt-files li { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--dsd-text-2); }
.dsd-ppt-preview { position: absolute; inset: 0; display: flex; flex-direction: column; border: 1px solid var(--dsd-line-strong); border-radius: 10px; background: #fff; overflow: hidden; z-index: 3; }
.dsd-ppt-preview iframe { flex: 1; width: 100%; border: 0; }
@media (max-width: 1180px) {
  .dsd-ppt-grid { grid-template-columns: 140px minmax(0, 1fr) 220px; }
}
.dsd-station { display: flex; flex-direction: column; gap: 12px; }
.dsd-station-split { display: grid; grid-template-columns: 200px minmax(0, 1fr); gap: 16px; align-items: start; }
.dsd-station-list { display: flex; flex-direction: column; gap: 4px; max-height: 60vh; overflow: auto; }
.dsd-station-item { padding: 7px 10px; border: 1px solid transparent; border-radius: 8px; background: transparent; text-align: left; font-size: 12px; color: var(--dsd-text-2); cursor: pointer; }
.dsd-station-item:hover { background: var(--dsd-surface-2); }
.dsd-station-item.is-active { border-color: var(--dsd-line-strong); background: var(--dsd-surface); color: var(--dsd-text-1); }
.dsd-station-editor { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.dsd-station-title { height: 34px; padding: 0 10px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 14px; color: var(--dsd-text-1); }
.dsd-station-code { padding: 12px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.7; color: var(--dsd-text-2); resize: vertical; }
.dsd-station-body { padding: 10px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 13px; line-height: 1.7; color: var(--dsd-text-2); resize: vertical; }
.dsd-station-row { display: flex; align-items: center; gap: 10px; }
.dsd-station-select { height: 30px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 12px; color: var(--dsd-text-2); }
.dsd-station-card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--dsd-line); border-radius: 8px; }
.dsd-station-text { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.dsd-station-hint { margin: 0; font-size: 11px; color: var(--dsd-text-4); }
.dsd-station-empty { margin: 0; padding: 24px 0; color: var(--dsd-text-3); font-size: 13px; }
.dsd-station-diff { grid-column: span 2; display: flex; flex-direction: column; gap: 6px; }
.dsd-station-preview { width: 100%; max-width: 100%; height: 480px; border: 1px solid var(--dsd-border); border-radius: 8px; background: #fff; }
.dsd-stage-start { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; padding: 48px 0; }
.dsd-seg { margin: 0; padding: 8px 10px; border-radius: 6px; font-size: 12px; line-height: 1.6; }
.dsd-seg p { margin: 0; }
.dsd-seg-actions { display: flex; gap: 6px; margin-top: 6px; }
.dsd-seg-actions .dsd-btn { padding: 2px 8px; font-size: 11px; }
.dsd-seg.is-keep { color: var(--dsd-text-3); }
.dsd-seg.is-replace { background: var(--dsd-surface-2); color: var(--dsd-text-1); }
.dsd-seg.is-delete { background: var(--dsd-danger-bg); color: var(--dsd-danger); text-decoration: line-through; }
.dsd-seg.is-add { background: rgba(22,163,74,.08); color: var(--dsd-success); }
.dsd-seg-arrow { color: var(--dsd-text-4); }
/* S3 设计台：分组面板，不再平铺表单 */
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
.dsd-start-actions { display: flex; gap: 8px; }
.dsd-start-examples { display: flex; flex-wrap: wrap; gap: 6px; }
.dsd-start h2 { margin: 8px 0 0; font-size: 13px; font-weight: 600; color: var(--dsd-text-2); }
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
/* S0.5 全屏设置 */
.dsd-set2 { display: flex; flex-direction: column; height: 100%; background: var(--dsd-bg); }
.dsd-set2-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--dsd-border); }
.dsd-set2-head h2 { margin: 0; font-size: 18px; }
.dsd-set2-tabs { display: flex; gap: 6px; padding: 10px 20px; border-bottom: 1px solid var(--dsd-border); }
.dsd-set2-body { flex: 1; overflow: auto; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
.dsd-set2-card { display: flex; flex-direction: column; gap: 8px; max-width: 720px; padding: 14px 16px; border: 1px solid var(--dsd-border); border-radius: 10px; background: var(--dsd-surface-1); }
.dsd-set2-card h3 { margin: 0; font-size: 13px; color: var(--dsd-text-2); }
.dsd-set2-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; }
.dsd-set2-note { margin: 0; font-size: 11px; color: var(--dsd-text-4); }
.dsd-set2-body select, .dsd-set2-body input[type="text"] { padding: 5px 8px; border: 1px solid var(--dsd-border); border-radius: 6px; background: var(--dsd-surface-1); font: inherit; font-size: 12px; color: var(--dsd-text-1); }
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
`
