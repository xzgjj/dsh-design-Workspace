/**
 * Workbench stylesheet.
 *
 * Layout rule: the workbench is one page with a fixed header, a scrolling
 * transcript, and a right-hand rail of analysis controls. Only the transcript
 * scrolls, so the composer never drifts and the scroll position always belongs
 * to the messages.
 *
 * Only `--dsw-alias-*` theme tokens are used for colors, borders, and text so
 * light and dark themes both come from the host. Class names are prefixed with
 * `drea-` to stay out of the host's namespace.
 */
export const WORKBENCH_CSS = `
.drea-root {
  display: flex;
  flex-direction: column;
  gap: 4px;
  height: calc(100vh - 40px);
  min-height: 560px;
  box-sizing: border-box;
  padding: 8px 24px 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.5;
  overflow: hidden;
}
.drea-header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  flex: none;
}
.drea-header-tools { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }
.drea-title { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; text-align: center; }
.drea-sub { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.drea-tabs { position: relative; display: flex; justify-content: center; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex: none; }
.drea-ws-trigger {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;
}
.drea-ws-trigger:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-trigger.is-open { border-color: var(--dsw-alias-label-primary); }
.drea-tab {
  position: relative;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13.5px;
  padding: 9px 14px;
  border-bottom: 2px solid transparent;
  cursor: pointer;
  transition: color 150ms ease;
}
.drea-tab:hover { color: var(--dsw-alias-label-primary); }
.drea-tab.is-active {
  color: var(--dsw-alias-label-primary);
  border-bottom-color: transparent;
  font-weight: 600;
}
.drea-tab::after {
  content: "";
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: -1px;
  height: 2px;
  background: var(--dsw-alias-brand-primary);
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 180ms cubic-bezier(0.2, 0.7, 0.2, 1);
}
.drea-tab.is-active::after { transform: scaleX(1); }
.drea-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.drea-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: none; }
.drea-dot.ok { background: var(--dsw-alias-state-success-primary); }
.drea-dot.warn { background: var(--dsw-alias-state-warn-primary); }
.drea-dot.err { background: var(--dsw-alias-state-error-primary); }
.drea-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.drea-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;
}
.drea-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.drea-btn:active:not(:disabled) { transform: scale(0.985); }
.drea-btn:disabled { opacity: 0.5; cursor: default; }
.drea-btn.is-active { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); }
.drea-btn-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); font-weight: 600; }
.drea-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); opacity: 0.92; }
.drea-input, .drea-select {
  box-sizing: border-box;
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  outline: none;
}
.drea-input:focus, .drea-select:focus {
  border-color: var(--dsw-alias-label-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent);
}
.drea-search { min-height: 30px; height: 30px; }
.drea-hint { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }
.drea-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; word-break: break-word; }
.drea-empty { padding: 12px 2px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }

/* Chat page: transcript + control rail. */
.drea-chat-page { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.drea-chat-page { position: relative; flex: 1; min-height: 0; display: flex; }
.drea-chat-body {
  flex: 1;
  min-height: 0;
  display: flex;
  padding-bottom: 12px;
}

/* Workspace drawer: overlays the conversation, never reduces its width. */
.drea-drawer-mask {
  position: absolute;
  inset: 0;
  z-index: 20;
  background: rgba(20, 20, 20, 0.10);
  animation: drea-fade-in 140ms ease both;
}
.drea-ws-drawer {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 21;
  width: min(286px, 86vw);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 12px 16px;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-layer-1);
  border-right: 1px solid var(--dsw-alias-border-l1);
  box-shadow: 12px 0 32px rgba(20, 20, 20, 0.08);
  animation: drea-drawer-in 180ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.drea-ws-head { display: flex; align-items: center; gap: 6px; min-height: 34px; flex: none; }
.drea-ws-title { font-size: 13px; font-weight: 600; white-space: nowrap; }
.drea-ws-new,
.drea-ws-close {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  transition: background 140ms ease;
}
.drea-ws-new { margin-left: auto; }
.drea-ws-new:hover,
.drea-ws-close:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.drea-ws-newchat {
  width: 100%;
  min-height: 34px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 140ms ease;
}
.drea-ws-newchat:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-newchat:disabled { opacity: 0.45; cursor: default; }
.drea-ws-sep { height: 1px; flex: none; background: var(--dsw-alias-border-l1); }
.drea-ws-workspace { display: flex; flex-direction: column; gap: 3px; border-bottom: 1px solid var(--dsw-alias-border-l1); padding-bottom: 8px; }
.drea-ws-workspace-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.drea-ws-workspace-value { font-size: 13px; font-weight: 600; word-break: break-all; line-height: 1.45; }
.drea-ws-path { word-break: break-all; line-height: 1.4; }
.drea-ws-search { display: flex; flex-direction: column; gap: 6px; }
.drea-search-results {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 220px;
  overflow-y: auto;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 4px;
}
.drea-search-hit {
  display: flex;
  flex-direction: column;
  gap: 1px;
  align-items: flex-start;
  width: 100%;
  border: 0;
  border-radius: 6px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12px;
  text-align: left;
  padding: 5px 7px;
  cursor: pointer;
}
.drea-search-hit:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-search-title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.drea-search-snippet { color: var(--dsw-alias-label-secondary); line-height: 1.4; word-break: break-all; }
.drea-ws-groups { display: flex; flex-direction: column; gap: 10px; }
.drea-ws-group { display: flex; flex-direction: column; gap: 2px; }
.drea-ws-group-title-row { display: flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 2px 0 4px; }
.drea-ws-group-title {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  line-height: 1.45;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-ws-group-new {
  width: 22px;
  height: 22px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.55;
  transition: opacity 140ms ease, background 140ms ease;
}
.drea-ws-group:hover .drea-ws-group-new,
.drea-ws-group-new:focus-visible { opacity: 1; }
.drea-ws-group-new:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-group-new:disabled { opacity: 0.3; cursor: default; }
.drea-ws-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 0;
  border-radius: 7px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  padding: 6px 8px;
  cursor: pointer;
}
.drea-ws-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-ws-item.is-active { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.drea-ws-item.is-archived { opacity: 0.55; }
.drea-ws-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Context menu and confirm dialog (plain white, no accent colour). */
.drea-menu-mask { position: fixed; inset: 0; z-index: 40; }
.drea-menu {
  position: fixed;
  z-index: 41;
  min-width: 148px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 5px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  box-shadow: 0 10px 28px rgba(20, 20, 20, 0.12);
  animation: drea-menu-in 120ms ease both;
}
.drea-menu-item {
  border: 0;
  border-radius: 7px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  padding: 7px 9px;
  cursor: pointer;
}
.drea-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-menu-item.is-danger { color: #b3261e; }
.drea-confirm { width: min(420px, 92vw); }
.drea-confirm-actions { justify-content: flex-end; }
.drea-thread {
  position: relative;
  display: flex;
  flex: 1;
  width: 100%;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 1px 2px rgba(20, 20, 20, 0.03);
}
.drea-view-tabs {
  flex: none;
  display: flex;
  justify-content: flex-start;
  gap: 30px;
  height: 44px;
  padding: 0 20px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.drea-view-tab {
  position: relative;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 16px;
  padding: 0 0 11px;
  margin-top: 16px;
  cursor: pointer;
}
.drea-view-tab:hover { color: var(--dsw-alias-label-primary); }
.drea-view-tab::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  border-radius: 2px;
  background: transparent;
}
.drea-view-tab.is-active {
  color: var(--dsw-alias-state-business-primary);
  font-weight: 600;
}
.drea-view-tab.is-active::after { background: var(--dsw-alias-state-business-primary); }
.drea-panel {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px 32px 28px;
}
.drea-thread-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 26px 32px 18px;
}
.drea-chat-stack {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(232px, 20%);
  gap: 16px;
  padding: 12px 20px 14px;
  box-sizing: border-box;
}
.drea-chat-main { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.drea-turns { display: flex; flex-direction: column; gap: 20px; width: 100%; }
.drea-turn {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  animation: drea-rise-in 200ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.drea-turn.is-user { align-items: flex-end; }
.drea-turn-role {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.drea-turn-text {
  white-space: normal;
  word-break: break-word;
  font-size: 14px;
  line-height: 1.72;
  max-width: 100%;
}
.drea-turn-text p { margin: 0 0 10px; }
.drea-turn-text p:last-child { margin-bottom: 0; }
.drea-md-heading {
  margin: 14px 0 7px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--dsw-alias-label-primary);
}
.drea-md-heading:first-child { margin-top: 0; }
.drea-md-list { margin: 4px 0 10px; padding-left: 20px; }
.drea-md-list li { margin: 2px 0; }
.drea-md-quote {
  margin: 6px 0 10px;
  padding: 4px 0 4px 10px;
  border-left: 2px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-tertiary);
}
.drea-md-code {
  position: relative;
  margin: 6px 0 10px;
  padding: 9px 11px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-x: auto;
}
.drea-md-lang {
  position: absolute;
  top: 4px;
  right: 8px;
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
}
.drea-md-inline {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 12.5px;
}
.drea-md-rule { margin: 12px 0; border: 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-turn-text strong { font-weight: 650; color: var(--dsw-alias-label-primary); }
.drea-turn-text a { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; }
.drea-turn.is-user .drea-turn-text {
  white-space: pre-wrap;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 9px 13px;
  max-width: 78%;
}
.drea-op-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.drea-op-chip {
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-caret { color: var(--dsw-alias-brand-primary); animation: drea-blink 1.1s steps(2, start) infinite; }
@keyframes drea-blink { to { opacity: 0; } }
.drea-welcome { max-width: 680px; margin: 7vh auto 0; text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.drea-welcome-title { margin: 0; font-size: 20px; font-weight: 600; }
.drea-welcome-text { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13.5px; line-height: 1.7; }
.drea-examples { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
.drea-chip {
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-1);
  color: inherit;
  border-radius: 999px;
  padding: 6px 12px;
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.drea-chip:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-jobcard {
  width: 100%;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 12px 14px;
  background: var(--dsw-alias-bg-base);
}
.drea-task-head { display: flex; align-items: center; gap: 10px; font-size: 12.5px; flex-wrap: wrap; }
.drea-task-title { font-weight: 600; }
.drea-jobcard-target { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 46%; }
.drea-pre {
  margin: 10px 0 0;
  background: var(--dsw-alias-bg-layer-2);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 12px 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 340px;
  overflow: auto;
}

/* Composer docked under the transcript. */
.drea-composer { flex: none; display: flex; flex-direction: column; gap: 6px; border-top: 1px solid var(--dsw-alias-border-l1); padding: 10px 16px 14px; }
.drea-drop-overlay {
  position: absolute;
  inset: 8px;
  z-index: 50;
  display: grid;
  place-items: center;
  border: 2px dashed var(--dsw-alias-brand-primary);
  border-radius: 12px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, transparent);
  pointer-events: none;
}
.drea-drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 22px 30px;
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: 0 8px 28px rgba(20, 20, 20, 0.12);
  text-align: center;
}
.drea-drop-icon { font-size: 26px; line-height: 1; color: var(--dsw-alias-brand-primary); }
.drea-drop-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.drea-drop-hint { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
.drea-drop-status { font-size: 12px; color: var(--dsw-alias-label-tertiary); padding: 0 2px; }
.drea-drop-error { font-size: 12px; color: var(--dsw-alias-state-error-primary); padding: 0 2px; }
.drea-composer-box {
  position: relative;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-base);
  padding: 9px 12px 8px;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
.drea-composer-box:focus-within {
  border-color: var(--dsw-alias-label-primary);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-label-primary) 7%, transparent);
}
.drea-composer-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 46px;
  max-height: 180px;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
}
.drea-composer-bar { display: flex; align-items: center; justify-content: flex-end; gap: 10px; margin-top: 6px; }
.drea-composer-hint { margin-right: auto; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.drea-composer-actions { display: flex; align-items: center; gap: 8px; }
.drea-send { min-width: 72px; border-radius: 999px; }
.drea-thread-error {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0 0 8px;
  padding: 10px 14px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 26%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, var(--dsw-alias-bg-layer-1));
}
.drea-error-title { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-state-error-primary); }
.drea-error-text { font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.drea-thread-notice {
  display: flex;
  align-items: center;
  margin: 0 0 8px;
  padding: 8px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
}
.drea-notice-text { font-size: 12.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.drea-slash {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin-bottom: 8px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 10;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
}
.drea-slash-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  padding: 7px 10px;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
}
.drea-slash-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-slash-label { font-weight: 600; }
.drea-slash-desc { color: var(--dsw-alias-label-secondary); }
.drea-mention {
  position: absolute;
  bottom: 100%;
  left: 0;
  right: 0;
  margin-bottom: 8px;
  z-index: 10;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 320px;
}
.drea-mention-head { font-size: 12px; font-weight: 600; padding: 2px 8px 4px; color: var(--dsw-alias-label-secondary); }
.drea-mention-list { overflow-y: auto; display: flex; flex-direction: column; gap: 2px; }
.drea-mention-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  align-items: flex-start;
  border: 0;
  border-radius: 8px;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 12.5px;
  padding: 6px 9px;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  max-width: 100%;
}
.drea-mention-item:hover { background: var(--dsw-alias-bg-layer-2); }

/* Control rail. */
.drea-rail {
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
}
.drea-rail-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drea-rail-title { font-size: 13px; font-weight: 600; }
.drea-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.drea-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.drea-row { display: flex; gap: 8px; align-items: center; }
.drea-row .drea-input { flex: 1; min-width: 0; }
.drea-run { width: 100%; height: 38px; }
.drea-rail-job {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  padding: 10px;
  background: var(--dsw-alias-bg-base);
}
.drea-runs {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  padding-bottom: 10px;
}
.drea-run-head { font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.drea-run-stats {
  font-size: 11.5px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
  word-break: break-word;
}
.drea-run-trace { display: flex; flex-direction: column; gap: 6px; max-height: 210px; overflow-y: auto; }
.drea-run-tool {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
}
.drea-run-tool-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drea-run-tool-name {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-run-tool-text {
  font-size: 11px;
  line-height: 1.45;
  color: var(--dsw-alias-label-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-all;
}
.drea-record-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 190px;
  overflow-y: auto;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 4px;
}
.drea-records {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  padding-bottom: 10px;
}
.drea-record-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drea-record-title { font-size: 11.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.drea-record-item {
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  grid-template-rows: auto auto;
  column-gap: 6px;
  row-gap: 1px;
  width: 100%;
  border: 0;
  border-radius: 6px;
  padding: 5px 6px;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.drea-record-item:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-record-item.is-active { background: var(--dsw-alias-bg-layer-2); }
.drea-record-index {
  grid-row: 1 / span 2;
  align-self: center;
  font-size: 10px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.drea-record-label { font-size: 11.5px; font-weight: 600; }
.drea-record-summary {
  font-size: 10.5px;
  line-height: 1.4;
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-record-detail {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  padding: 8px;
  background: var(--dsw-alias-bg-base);
}
.drea-record-detail-head { display: flex; align-items: flex-start; gap: 6px; }
.drea-record-detail-title { font-size: 11px; line-height: 1.45; color: var(--dsw-alias-label-secondary); word-break: break-word; }
.drea-record-section-label { font-size: 10.5px; color: var(--dsw-alias-label-secondary); margin-top: 4px; }
.drea-record-pre {
  margin: 0;
  max-height: 190px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.45;
}
.drea-record-pre[data-error] { color: #b3261e; }
.drea-clear { margin-top: auto; }
.drea-rail-foot { line-height: 1.6; }

/* Other tabs: a scrolling page of panels. */
.drea-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 28px;
  width: 100%;
  box-sizing: border-box;
  animation: drea-rise-in 180ms cubic-bezier(0.2, 0.7, 0.2, 1) both;
}
.drea-panel {
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  padding: 18px 20px;
  min-width: 0;
}
.drea-panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.drea-panel-title { margin: 0; font-size: 14px; font-weight: 600; }
.drea-engine { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-engine:first-child { border-top: 0; padding-top: 0; }
.drea-engine-name { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; }
.drea-engine-path { margin-top: 3px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--dsw-alias-label-secondary); word-break: break-all; }
.drea-list { display: flex; flex-direction: column; max-height: 420px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.drea-tool { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-tool:first-child { border-top: 0; }
.drea-tool-name { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; font-weight: 600; }
.drea-tool-desc { font-size: 12px; color: var(--dsw-alias-label-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.drea-page-error { padding: 6px 4px 0; }

/* File picker. */
.drea-modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.34);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 60;
}
.drea-modal {
  width: min(600px, 92vw);
  max-height: 78vh;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 14px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.26);
}
.drea-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.drea-modal-title { margin: 0; font-size: 14px; font-weight: 600; }
.drea-modal-path { display: flex; gap: 8px; align-items: center; }
.drea-path-box { position: relative; flex: 1; min-width: 0; display: flex; gap: 6px; }
.drea-path-box .drea-input { flex: 1; min-width: 0; }
.drea-path-roots { width: 34px; flex: none; padding: 0; font-size: 14px; }
.drea-root-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 2;
  width: 180px;
  max-height: 260px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: 0 10px 26px rgba(20, 20, 20, 0.14);
}
.drea-root-menu .drea-menu-item {
  width: 100%;
  min-height: 30px;
  display: flex;
  align-items: center;
  text-align: left;
}
.drea-picker-list { flex: 1; min-height: 0; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; }
.drea-picker-row {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border: 0;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: none;
  color: inherit;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.drea-picker-row:first-child { border-top: 0; }
.drea-picker-row:hover { background: var(--dsw-alias-bg-layer-2); }
.drea-picker-row.is-dir { font-weight: 600; }
.drea-picker-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drea-model-modal { width: min(430px, 92vw); }
.drea-model-actions { justify-content: flex-end; }
.drea-model-page { display: flex; flex-direction: column; gap: 14px; max-width: 460px; }

/* v8.1: settings rail docked to the right of the conversation column. */
.drea-controls {
  flex: none;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-self: start;
  max-height: 100%;
  overflow-y: auto;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
}
.drea-controls-head { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.drea-controls-title { font-size: 12.5px; font-weight: 600; }
.drea-controls-stats { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.5; }
.drea-fields { display: flex; flex-direction: column; gap: 10px; }
.drea-controls-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.drea-controls-run { justify-content: flex-start; }
.drea-controls .drea-run { width: auto; min-width: 88px; height: 34px; padding: 0 16px; align-self: flex-start; }
.drea-run-footer {
  flex: none;
  padding: 6px 4px 0;
}
.drea-run-summary {
  width: 100%;
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.drea-controls-foot { margin: 0; line-height: 1.5; }

/* v8.1: agent process disclosure (context / reasoning / tool calls). */
.drea-act-group { width: 100%; margin: 1px 0 10px; }
.drea-act-group-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.6;
  text-align: left;
  cursor: pointer;
}
.drea-act-group-head:hover .drea-act-group-title { color: var(--dsw-alias-label-primary); }
.drea-act-group-chevron { flex: none; width: 10px; opacity: 0.75; }
.drea-act-group-title { flex: none; }
.drea-act-group-hint {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}
.drea-act-group.is-running .drea-act-group-title { color: var(--dsw-alias-label-secondary); }
.drea-activity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  margin: 5px 0 2px 3px;
  padding-left: 13px;
  border-left: 1px solid var(--dsw-alias-border-l1);
}
.drea-act {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-tertiary);
}
.drea-act-head {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
  padding: 1px 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.drea-act-head:hover .drea-act-label { color: var(--dsw-alias-label-primary); }
.drea-act-chevron { flex: none; width: 9px; opacity: 0.65; }
.drea-act-state { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.drea-act.is-running .drea-act-state { background: var(--dsw-alias-brand-primary); animation: drea-pulse 1.4s ease-in-out infinite; }
.drea-act.is-done .drea-act-state { background: var(--dsw-alias-state-success-primary, #0f8f64); }
.drea-act.is-failed .drea-act-state { background: var(--dsw-alias-state-error-primary); }
.drea-act-label { flex: none; color: var(--dsw-alias-label-secondary); }
.drea-act-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drea-act.is-failed .drea-act-label { color: var(--dsw-alias-state-error-primary); }
.drea-act-body { display: block; }
.drea-act-section {
  margin: 4px 0 0 31px;
  font-size: 11px;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary));
}
.drea-act-detail {
  margin: 2px 0 4px 31px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2);
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 140px;
  overflow-y: auto;
}
@keyframes drea-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
.drea-live-status {
  width: 100%;
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--dsw-alias-label-tertiary);
}
.drea-turn-foot { font-size: 12px; color: var(--dsw-alias-label-tertiary); margin-top: 2px; }

/* v8: independent trajectory page. */
.drea-traj-head { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
.drea-traj-title { flex: none; font-size: 13px; font-weight: 600; }
.drea-traj-axis {
  display: flex;
  height: 26px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-2);
}
.drea-traj-seg {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 34px;
  padding: 0 4px;
  font-size: 10.5px;
  color: var(--dsw-alias-label-secondary);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, transparent);
  border-right: 1px solid var(--dsw-alias-border-l1);
  overflow: hidden;
  white-space: nowrap;
}
.drea-traj-seg:last-child { border-right: 0; }
.drea-traj-seg.is-est { opacity: 0.55; }
.drea-traj-rounds { display: flex; flex-direction: column; gap: 12px; }
.drea-traj-round {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-base);
}
.drea-traj-round-head { display: flex; align-items: baseline; gap: 10px; font-size: 12px; font-weight: 600; }
.drea-traj-row { display: flex; gap: 10px; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary); min-width: 0; text-align: left; }
.drea-traj-tag {
  flex: none;
  min-width: 48px;
  box-sizing: border-box;
  padding: 1px 8px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
  background: var(--dsw-alias-bg-layer-2);
}
.drea-traj-row.is-user .drea-traj-tag { color: #2563eb; background: color-mix(in srgb, #3b82f6 14%, transparent); }
.drea-traj-row.is-context .drea-traj-tag { color: #0f8f64; background: color-mix(in srgb, #10b981 16%, transparent); }
.drea-traj-row.is-assistant .drea-traj-tag { color: #7c4dff; background: color-mix(in srgb, #8b5cf6 15%, transparent); }
.drea-traj-row.is-tool .drea-traj-tag { color: #b45309; background: color-mix(in srgb, #f59e0b 18%, transparent); }
.drea-traj-text { min-width: 0; overflow-wrap: anywhere; }
.drea-traj-row.is-tool .drea-traj-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.drea-traj-row.is-user .drea-traj-text { color: var(--dsw-alias-label-primary); }

/* v8.1: stats keeps its main column and pins the subagent manager on the right. */
.drea-stats-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(260px, 28%);
  grid-template-rows: auto auto 1fr;
  column-gap: 20px;
  align-items: start;
}
.drea-stats-panel > .drea-rail-head { grid-column: 1; grid-row: 1; }
.drea-stats-panel > .drea-runs { grid-column: 1; grid-row: 2; }
.drea-stats-panel > .drea-records { grid-column: 1; grid-row: 3; }
.drea-subagents {
  grid-column: 2;
  grid-row: 1 / 4;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-base);
  position: sticky;
  top: 0;
  max-height: calc(100vh - 190px);
  overflow-y: auto;
}
.drea-subagent-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.drea-subagent-title { font-size: 12.5px; font-weight: 600; }
.drea-subagent-policy { margin: 0; line-height: 1.5; }
.drea-subagent-list { display: flex; flex-direction: column; gap: 8px; }
.drea-subagent-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
}
.drea-subagent-item.is-running { border-color: color-mix(in srgb, #10b981 34%, var(--dsw-alias-border-l1)); }
.drea-subagent-item.is-diagnostic { border-color: color-mix(in srgb, #f59e0b 34%, var(--dsw-alias-border-l1)); }
.drea-subagent-item-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
.drea-subagent-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); }
.drea-subagent-item.is-running .drea-subagent-dot { background: #10b981; box-shadow: 0 0 0 3px color-mix(in srgb, #10b981 18%, transparent); }
.drea-subagent-item.is-diagnostic .drea-subagent-dot { background: #f59e0b; }
.drea-subagent-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; font-weight: 600; }
.drea-subagent-desc { font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.drea-subagent-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drea-subagent-state { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
.drea-subagent-close { padding: 2px 8px; font-size: 11.5px; }
.drea-empty.is-err { color: var(--dsw-alias-state-error-primary); }

/* Capability panel: format families on the left, verdict on the right. */
.drea-caps { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.drea-caps-head { display: flex; flex-direction: column; gap: 4px; }
.drea-caps-title { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: 0.01em; }
.drea-caps-note { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 1.6; }
.drea-caps-table { display: flex; flex-direction: column; margin-top: 12px; }
.drea-caps-row {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) minmax(220px, 1.6fr) minmax(96px, auto);
  gap: 16px;
  align-items: start;
  padding: 10px 0;
  border-top: 1px dashed var(--dsw-alias-border-l1);
}
.drea-caps-row:first-child { border-top: 0; padding-top: 2px; }
.drea-caps-label { font-size: 12.5px; font-weight: 600; }
.drea-caps-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.drea-caps-chip {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10.5px;
  line-height: 1.6;
}
.drea-caps-detail { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; }
.drea-caps-side { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
.drea-caps-state {
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  font-size: 11px;
  line-height: 1.7;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
}
.drea-caps-state.is-core { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.drea-caps-state.is-provider { border-style: dashed; color: var(--dsw-alias-label-secondary); }
.drea-caps-state.is-unsupported { opacity: 0.72; }
.drea-caps-requires { font-size: 11px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.drea-caps-providers {
  margin-top: 14px;
  padding: 12px 14px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
}
.drea-caps-sub { font-size: 12.5px; font-weight: 600; margin-bottom: 6px; }
.drea-caps-provider {
  display: grid;
  grid-template-columns: 10px 68px minmax(150px, 1fr) 148px minmax(0, 1.4fr);
  gap: 10px;
  align-items: center;
  padding: 5px 0;
  font-size: 12px;
}
.drea-caps-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dsw-alias-label-tertiary);
  opacity: 0.55;
}
.drea-caps-dot[data-on='true'] { background: #10b981; opacity: 1; box-shadow: 0 0 0 3px color-mix(in srgb, #10b981 16%, transparent); }
.drea-caps-provider-name { font-weight: 600; }
.drea-caps-env {
  color: var(--dsw-alias-label-secondary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-caps-provider-state { color: var(--dsw-alias-label-tertiary); font-size: 11.5px; white-space: nowrap; }
.drea-caps-path {
  color: var(--dsw-alias-label-tertiary);
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drea-caps-foot { margin: 8px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 11.5px; line-height: 1.6; }

@media (max-width: 900px) {
  .drea-caps-row { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .drea-caps-side { flex-direction: row; align-items: center; }
  .drea-caps-provider { grid-template-columns: 10px 60px minmax(0, 1fr); }
  .drea-caps-env, .drea-caps-path { display: none; }
}

@media (max-width: 900px) {
  .drea-chat-stack { grid-template-columns: minmax(0, 1fr); }
  .drea-controls { max-height: none; }
  .drea-stats-panel { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto auto auto; }
  .drea-stats-panel > .drea-subagents { grid-column: 1; grid-row: 4; position: static; max-height: none; }
}
@keyframes drea-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes drea-rise-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
@keyframes drea-drawer-in { from { transform: translateX(-12px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }
@keyframes drea-menu-in { from { transform: translateY(-4px) scale(0.98); opacity: 0; } to { transform: translateY(0) scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .drea-drawer-mask,
  .drea-ws-drawer,
  .drea-turn,
  .drea-page,
  .drea-model-page { animation: none; }
  .drea-tab::after { transition: none; }
}
`
