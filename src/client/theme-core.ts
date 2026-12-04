/**
 * 基础样式：token、导航、对话、工位卡片等「骨架」部分。
 *
 * 与 theme-panels.ts 拼成完整 CSS；拆开是为了让单文件可读。
 */

export const CORE_CSS = `.dsd-root {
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
  --dsd-dur-screen: 180ms; --dsd-dur-nudge: 150ms; --dsd-dur-fade: 150ms; --dsd-dur-nav: 200ms; --dsd-stagger: 30ms;
  --dsd-ease-expand: cubic-bezier(.32,.72,0,1); --dsd-ease-screen: ease-in-out;
  height: 100%; display: flex; position: relative; overflow: hidden;
  background: var(--dsd-bg); color: var(--dsd-text-1); font: 14px/1.6 var(--dsd-font);
}
.dsd-root *, .dsd-root *::before, .dsd-root *::after { box-sizing: border-box; }
.dsd-root a { color: inherit; text-decoration: none; }
.dsd-layout { display: flex; flex: 1; min-width: 0; min-height: 0; }
.dsd-nav { width: 204px; flex: 0 0 204px; display: flex; flex-direction: column; padding: 14px 10px 10px;
  background: var(--dsd-rail); border-right: 1px solid var(--dsd-line); overflow-y: auto;
  transition: width var(--dsd-dur-nav) var(--dsd-ease-expand), flex-basis var(--dsd-dur-nav) var(--dsd-ease-expand), padding var(--dsd-dur-nav) var(--dsd-ease-expand); }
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
/* 窄轨（rail）：进入工位后只留图标，把 148px 还给正文。
   首页锚点保留文字（唯一带字的一项），保证随时能点回主区。
   overflow: visible 是为了让悬停气泡能越过 56px 边界；工位只有 7 项，不会滚动。
   z-index: 6 压过顶栏（5），否则气泡在首屏 y 区间会被顶栏盖住。 */
.dsd-nav[data-mode="rail"] { width: 56px; flex-basis: 56px; padding: 14px 8px;
  overflow: visible; position: relative; z-index: 6; }
.dsd-nav[data-mode="rail"] .dsd-nav-head,
.dsd-nav[data-mode="rail"] .dsd-nav-group-label,
.dsd-nav[data-mode="rail"] .dsd-nav-foot,
.dsd-nav[data-mode="rail"] .dsd-nav-pill { display: none; }
.dsd-nav[data-mode="rail"] .dsd-nav-group { margin-top: 6px; }
.dsd-nav[data-mode="rail"] .dsd-nav-item { justify-content: center; padding: 0; gap: 0; }
.dsd-nav[data-mode="rail"] .dsd-nav-item[data-home="true"] { flex-direction: column; gap: 1px; height: 46px; }
.dsd-nav[data-mode="rail"] .dsd-nav-label { max-width: 0; opacity: 0;
  transition: opacity var(--dsd-dur-fade) ease-out, max-width var(--dsd-dur-fade) ease-out; }
.dsd-nav[data-mode="rail"] .dsd-nav-item[data-home="true"] .dsd-nav-label { max-width: 40px; opacity: 1;
  font-size: 11px; line-height: 1.2; letter-spacing: .02em; }
.dsd-nav[data-mode="rail"] .dsd-nav-item:hover,
.dsd-nav[data-mode="rail"] .dsd-nav-item[data-active="true"] { background: var(--dsd-hover); border-radius: 8px; }
.dsd-nav-tip { position: absolute; left: calc(100% + 8px); top: 50%; z-index: 2; transform: translateY(-50%);
  padding: 4px 9px; border-radius: 8px; border: 1px solid var(--dsd-line); background: var(--dsd-surface);
  color: var(--dsd-text-2); font-size: 11px; line-height: 1.4; white-space: nowrap; pointer-events: none;
  opacity: 0; visibility: hidden;
  transition: opacity var(--dsd-dur-fade) ease-out 150ms, visibility 0s linear 300ms; }
.dsd-nav-item:hover .dsd-nav-tip, .dsd-nav-item:focus-visible .dsd-nav-tip { opacity: 1; visibility: visible; transition-delay: 0s; }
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
.dsd-chip[data-on="false"] { color: var(--dsd-text-2); border-color: var(--dsd-line); }
.dsd-chip[data-on="false"] .dsd-chip-dot { background: var(--dsd-text-4); }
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
/* P30：画布页不渲染页面层（见 canvas-layer.ts）；这里再兜一层，避免任何页面层残留在宿主之上吃掉点击。 */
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
.dsd-ppt-preview { position: absolute; top: 0; right: 0; bottom: 0; width: min(44%, 620px); display: flex; flex-direction: column; border: 1px solid var(--dsd-line-strong); border-radius: 10px 0 0 10px; background: #fff; overflow: hidden; z-index: 3; box-shadow: var(--dsd-shadow-lg); animation: dsd-drawer-in var(--dsd-dur-panel) var(--dsd-ease-expand) both; }
.dsd-ppt-preview-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 44px; padding: 0 12px; border-bottom: 1px solid var(--dsd-line); font-size: 12px; color: var(--dsd-text-2); }
.dsd-ppt-preview iframe { flex: 1; width: 100%; border: 0; }
@keyframes dsd-drawer-in { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }
/* 工位内对话：与首页同宽（720px）居中，不铺满、不占满屏。 */
.dsd-ppt-chat, .dsd-station-chat { width: min(720px, 100%); margin: 0 auto; padding: 4px 0 8px; border-bottom: 1px solid var(--dsd-line); }
.dsd-ppt[data-chat="true"] { grid-template-rows: auto minmax(0, 1fr) minmax(240px, 44vh); }
.dsd-ppt[data-chat="true"] .dsd-ppt-chat { border-top: 1px solid var(--dsd-line); border-bottom: 0; padding-top: 8px; display: flex; }
.dsd-ppt-chat .dsdc-inline, .dsd-station-chat .dsdc-inline { flex: 1; min-height: 0; height: 100%; }
.dsd-ppt-chat .dsdc-inline .dsdc-thread, .dsd-station-chat .dsdc-inline .dsdc-thread { flex: 1; max-height: none; }
.dsd-station { position: relative; height: 100%; min-height: 0; }
@media (max-width: 1180px) {
  .dsd-ppt-grid { grid-template-columns: 140px minmax(0, 1fr) 220px; }
}
.dsd-station { display: flex; flex-direction: column; gap: 12px; }
.dsd-station-main { flex: 1; min-height: 0; overflow: auto; }
/* 对话打开时正文只保留必要高度，把纵向空间让给消息流。 */
.dsd-station[data-chat="true"] .dsd-station-main { flex: 0 1 auto; max-height: 42%; overflow: auto; }
.dsd-station[data-chat="true"] .dsd-station-chat { margin-top: auto; flex: 1; min-height: 240px; border-top: 1px solid var(--dsd-line); border-bottom: 0; padding-top: 8px; }
.dsd-station-chat { display: flex; min-height: 0; }
.dsd-station-chat > * { flex: 1; min-width: 0; }
/* 网页工位（P28）：左栏只有对话，页面只进右侧浏览器。 */
.dsd-station[data-kind="page"][data-chat="true"] .dsd-station-main { display: none; }
.dsd-station[data-kind="page"][data-chat="true"] .dsd-station-chat {
  margin-top: 0;
  min-height: 0;
  border-top: 0;
  border-bottom: 0;
  padding-top: 0;
}
/* 工位里复用首页工作区面板：浮在右上，不挤压正文。 */
.dsd-ws-pop {
  --dsdc-ink: var(--dsd-text-1);
  --dsdc-muted: var(--dsd-text-3);
  --dsdc-faint: var(--dsd-text-4);
  --dsdc-line: var(--dsd-line);
  --dsdc-line-strong: var(--dsd-line-strong);
  --dsdc-fill: var(--dsd-surface-2);
  position: absolute;
  z-index: 40;
  top: 56px;
  right: 16px;
  width: min(238px, 86vw);
  max-height: min(70vh, 560px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--dsd-line);
  border-radius: 12px;
  background: var(--dsd-surface);
  box-shadow: 0 18px 44px rgba(15, 23, 42, .16);
}
.dsd-ws-pop-head { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsd-text-1); }
.dsd-ws-pop-head > strong { flex: 1; }
.dsd-ws-pop-close { width: 26px; height: 26px; border: 0; border-radius: 7px; background: transparent; color: var(--dsd-text-3); cursor: pointer; }
.dsd-ws-pop-close:hover { background: var(--dsd-surface-2); color: var(--dsd-text-1); }
.dsd-ws-pop .dsdc-side { display: flex; width: 100%; flex: 1; min-height: 0; padding: 0; border: 0; overflow: auto; }
.dsd-station-editor { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.dsd-station-title { height: 34px; padding: 0 10px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 14px; color: var(--dsd-text-1); }
.dsd-station-body { padding: 10px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 13px; line-height: 1.7; color: var(--dsd-text-2); resize: vertical; }
.dsd-station-row { display: flex; align-items: center; gap: 10px; }
.dsd-station-select { height: 30px; border: 1px solid var(--dsd-line); border-radius: 8px; background: var(--dsd-surface); font-size: 12px; color: var(--dsd-text-2); }
.dsd-station-card { display: flex; flex-direction: column; gap: 6px; padding: 12px; border: 1px solid var(--dsd-line); border-radius: 8px; }
.dsd-station-text { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.dsd-station-hint { margin: 0; font-size: 11px; color: var(--dsd-text-4); }
.dsd-station-diff { grid-column: span 2; display: flex; flex-direction: column; gap: 6px; }
.dsd-stage-start { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; padding: 48px 0; }
.dsd-seg { margin: 0; padding: 8px 10px; border-radius: 6px; font-size: 12px; line-height: 1.6; }
.dsd-seg p { margin: 0; }
.dsd-seg-actions { display: flex; gap: 6px; margin-top: 6px; }
.dsd-seg-actions .dsd-btn { padding: 2px 8px; font-size: 11px; }
.dsd-seg.is-keep { color: var(--dsd-text-3); }
.dsd-seg.is-replace { background: var(--dsd-surface-2); color: var(--dsd-text-1); }
.dsd-seg.is-delete { background: var(--dsd-danger-bg); color: var(--dsd-danger); text-decoration: line-through; }
.dsd-seg.is-add { background: rgba(22,163,74,.08); color: var(--dsd-success); }
.dsd-seg-arrow { color: var(--dsd-text-4); }`
