/** 对话页样式分片：style-conversation-base（由 style.ts 按分节顺序拼接，顺序即层叠顺序）。 */

export const CSS = `
.dsdc-root {
  --dsdc-ink: var(--dsd-ink, #111827);
  --dsdc-muted: var(--dsd-muted, #6b7280);
  --dsdc-faint: var(--dsd-faint, #9aa1ad);
  --dsdc-line: var(--dsd-line, #e6e8ee);
  --dsdc-line-strong: var(--dsd-line-strong, #d9dde6);
  --dsdc-fill: var(--dsd-fill, #f4f5f8);
  --dsdc-blue: var(--dsd-blue, #2563eb);
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  color: var(--dsdc-ink);
}

/* ---------- 欢迎态 ---------- */
.dsdc-root[data-mode="welcome"] {
  min-height: calc(100vh - 148px);
  justify-content: center;
  padding: 6vh 0 12vh;
}
.dsdc-welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 0 24px;
}
.dsdc-kicker {
  font-size: 11px;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--dsdc-faint);
}
.dsdc-hero-title {
  display: flex;
  justify-content: center;
  gap: .015em;
  margin: 0;
  color: #1d1d1f;
  font-size: 36px;
  line-height: 1.12;
  letter-spacing: -.04em;
  font-weight: 600;
  text-align: center;
}
.dsdc-hero-char {
  display: inline-block;
  opacity: 0;
  transform: translate3d(0, .34em, 0) scale(.985);
  filter: blur(7px);
  transform-origin: 50% 82%;
  animation: dsdc-hero-rise 760ms cubic-bezier(.16, 1, .3, 1) both;
  will-change: transform, opacity, filter;
}
@keyframes dsdc-hero-rise {
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
    filter: blur(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .dsdc-hero-char {
    opacity: 1;
    transform: none;
    filter: none;
    animation: none;
  }
}
.dsdc-welcome .dsdc-composer { width: min(760px, 100%); margin: 0; padding: 0; }
.dsdc-welcome .dsdc-foot { justify-content: center; }
.dsdc-examples {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  max-width: 760px;
}
.dsdc-example {
  appearance: none;
  border: 1px solid var(--dsdc-line);
  background: #fff;
  color: var(--dsdc-ink);
  font: inherit;
  font-size: 13px;
  padding: 7px 12px;
  border-radius: 999px;
  cursor: pointer;
}
.dsdc-example:hover { border-color: var(--dsdc-line-strong); background: var(--dsdc-fill); }

/* ---------- 对话态 ---------- */
.dsdc-root[data-mode="chat"] { height: calc(100vh - 148px); min-height: 520px; }
.dsdc-head {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 4px;
  border-bottom: 1px solid var(--dsdc-line);
  flex: none;
}
.dsdc-tabs { display: flex; gap: 2px; }
.dsdc-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 13px;
  padding: 6px 12px;
  border-radius: 8px;
  cursor: pointer;
}
.dsdc-tab[data-active="true"] { background: var(--dsdc-fill); color: var(--dsdc-ink); font-weight: 600; }
.dsdc-side-toggle {
  appearance: none;
  border: 1px solid var(--dsdc-line);
  background: #fff;
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 12px;
  padding: 5px 10px;
  border-radius: 8px;
  cursor: pointer;
}
.dsdc-side-toggle[aria-expanded="true"] { color: var(--dsdc-ink); border-color: var(--dsdc-line-strong); background: var(--dsdc-fill); }
.dsdc-model-badge {
  margin-left: auto;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--dsdc-faint);
  font-variant-numeric: tabular-nums;
}
.dsdc-ws-dock {
  position: absolute;
  top: 18px;
  right: 22px;
  appearance: none;
  border: 1px solid var(--dsdc-line);
  background: rgba(255, 255, 255, .86);
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 12px;
  padding: 6px 13px;
  border-radius: 999px;
  cursor: pointer;
  backdrop-filter: blur(14px);
}
.dsdc-ws-dock:hover { border-color: var(--dsdc-line-strong); color: var(--dsdc-ink); }

.dsdc-body { flex: 1; display: flex; gap: 16px; min-height: 0; padding: 0 4px; }
.dsdc-scroll { flex: 1; min-width: 0; overflow-y: auto; padding: 22px 0 8px; }
.dsdc-thread { width: min(760px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 26px; }

/* ---------- 回合 ---------- */
.dsdc-turn { display: flex; flex-direction: column; gap: 8px; }
.dsdc-turn[data-role="user"] { align-items: flex-end; gap: 4px; }
.dsdc-turn-head { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--dsdc-faint); }
.dsdc-turn-who { font-weight: 600; color: var(--dsdc-ink); }
.dsdc-turn-flag { color: var(--dsdc-muted); }
.dsdc-turn-flag[data-error="true"] { color: #b42318; }
.dsdc-turn-caret { color: var(--dsdc-muted); animation: dsdc-blink 1s steps(2, start) infinite; }
/* 运行期提示：没有正文时它就是「还活着」的证据，必须能占一行且不换行。 */
.dsdc-live-hint {
  color: var(--dsdc-faint);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@keyframes dsdc-blink { to { visibility: hidden; } }

.dsdc-turn-body { max-width: 100%; font-size: 14px; line-height: 1.7; word-break: break-word; }
.dsdc-turn-body[data-user="true"] {
  max-width: min(560px, 88%);
  padding: 10px 14px;
  border-radius: 12px;
  background: #fff;
  border: 1px solid var(--dsdc-line-strong);
  white-space: pre-wrap;
}
.dsdc-turn[data-live="true"] .dsdc-turn-body { border-style: dashed; padding: 10px 14px; background: #fbfbfd; }
.dsdc-turn-foot { font-size: 11px; color: var(--dsdc-faint); }

/* ---------- Markdown ---------- */
.dsdc-md { display: flex; flex-direction: column; gap: 10px; }
.dsdc-md-p { margin: 0; }
.dsdc-md-h { margin: 6px 0 0; font-size: 15px; font-weight: 600; }
.dsdc-md-list { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
.dsdc-md-quote { margin: 0; padding: 6px 0 6px 12px; border-left: 2px solid var(--dsdc-line-strong); color: var(--dsdc-muted); }
.dsdc-md-pre { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--dsdc-fill); overflow-x: auto; font-size: 12.5px; line-height: 1.6; }
.dsdc-md-code { padding: 1px 5px; border-radius: 4px; background: var(--dsdc-fill); font-size: 12.5px; }
.dsdc-md-rule { border: 0; border-top: 1px solid var(--dsdc-line); margin: 4px 0; width: 100%; }

/* ---------- 过程链 ---------- */
.dsdc-chain { display: flex; flex-direction: column; gap: 2px; }
.dsdc-chain-group {
  display: flex;
  align-items: baseline;
  gap: 8px;
  appearance: none;
  border: 0;
  background: transparent;
  padding: 2px 0;
  font: inherit;
  font-size: 12px;
  color: var(--dsdc-muted);
  cursor: pointer;
  text-align: left;
}
.dsdc-chain-title { color: var(--dsdc-ink); font-weight: 600; }
.dsdc-chain-hint { color: var(--dsdc-faint); font-size: 11px; }
.dsdc-chain[data-running="true"] .dsdc-chain-title::after {
  content: "";
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-left: 6px;
  border-radius: 50%;
  background: var(--dsdc-muted);
  animation: dsdc-pulse 1.2s ease-in-out infinite;
}
@keyframes dsdc-pulse { 0%, 100% { opacity: .3; } 50% { opacity: 1; } }

.dsdc-chain-rows { display: flex; flex-direction: column; gap: 2px; padding-left: 8px; }
.dsdc-chain-row {
  border-left: 2px solid var(--dsdc-line);
  padding-left: 10px;
  font-size: 12.5px;
  color: var(--dsdc-muted);
}
.dsdc-chain-head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 0;
  cursor: pointer;
  list-style: none;
  min-width: 0;
}
.dsdc-chain-head::-webkit-details-marker { display: none; }
.dsdc-chain-chevron { width: 10px; color: var(--dsdc-faint); flex: none; }
.dsdc-chain-chevron::before { content: "›"; }
.dsdc-chain-row[open] .dsdc-chain-chevron::before { content: "⌄"; }
.dsdc-chain-row:not([open]) .dsdc-chain-chevron::before { content: "›"; }
.dsdc-chain-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--dsdc-line-strong); flex: none; }
.dsdc-chain-row[data-state="running"] .dsdc-chain-dot { background: var(--dsdc-muted); animation: dsdc-pulse 1.2s infinite; }
.dsdc-chain-row[data-state="done"] .dsdc-chain-dot { background: #178a50; }
.dsdc-chain-row[data-state="failed"] .dsdc-chain-dot { background: #b42318; }
.dsdc-chain-label { color: var(--dsdc-ink); flex: none; }
.dsdc-chain-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.dsdc-chain-row[data-state="failed"] .dsdc-chain-text { color: #b42318; }
.dsdc-chain-detail { padding: 6px 0 8px; }
.dsdc-chain-section { font-size: 11px; color: var(--dsdc-faint); margin-bottom: 3px; }
.dsdc-chain-body {
  margin: 0 0 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--dsdc-fill);
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 240px;
  overflow: auto;
}
.dsdc-chain-body[data-error="true"] { color: #b42318; background: #fff5f4; }

`
