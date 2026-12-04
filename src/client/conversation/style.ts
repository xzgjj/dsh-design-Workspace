/**
 * 对话页样式（`dsdc-` 前缀）。
 *
 * 两态：欢迎态垂直居中（Hero + 输入器），对话态输入器沉底、正文贴顶。
 * 过程链（`dsdc-chain-`）默认折叠，运行中展开；行明细用原生 `details`。
 * 全站纯白、1px 线、无渐变、无投影；蓝色只出现在焦点环。
 */

export const CONVERSATION_CSS = `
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

/* ---------- 输入器 ---------- */
.dsdc-composer {
  width: min(760px, 100%);
  margin: 0 auto;
  padding: 10px 0 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: none;
  position: relative;
}
.dsdc-box {
  position: relative;
  border: 1px solid var(--dsdc-line-strong);
  border-radius: 16px;
  background: #fff;
  padding: 10px 12px 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsdc-box:focus-within { border-color: var(--dsdc-ink); box-shadow: 0 0 0 3px rgba(37, 99, 235, .12); }
.dsdc-box[data-drag="true"] { border-style: dashed; border-color: var(--dsdc-ink); }
.dsdc-box[data-picker="true"] { border-color: var(--dsdc-ink); }
.dsdc-input {
  width: 100%;
  min-height: 40px;
  max-height: 180px;
  border: 0;
  outline: none;
  resize: none;
  font: inherit;
  font-size: 14px;
  line-height: 1.6;
  color: var(--dsdc-ink);
  background: transparent;
}
.dsdc-tools { display: flex; align-items: center; gap: 10px; }
.dsdc-tool-hint {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--dsdc-faint);
}
.dsdc-tool {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 12px;
  padding: 4px 7px;
  border-radius: 7px;
  cursor: pointer;
}
.dsdc-tool:hover { background: var(--dsdc-fill); color: var(--dsdc-ink); }
.dsdc-picker-item[data-active="true"] { background: var(--dsdc-fill); }
.dsdc-stats-wrap { width: min(760px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.dsdc-subagents { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--dsdc-line); padding-top: 12px; }
.dsdc-subagent { display: flex; align-items: baseline; gap: 8px; padding: 6px 8px; border-radius: 8px; font-size: 12.5px; }
.dsdc-subagent:hover { background: var(--dsdc-fill); }
.dsdc-subagent-name { color: var(--dsdc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-subagent-state { font-size: 11px; color: var(--dsdc-faint); }
.dsdc-subagent-state[data-state="running"] { color: var(--dsdc-ink); font-weight: 600; }
.dsdc-subagent-state[data-state="diagnostic"] { color: #b42318; }
.dsdc-subagent .dsdc-tool { margin-left: auto; }
.dsdc-send {
  margin-left: auto;
  appearance: none;
  border: 1px solid var(--dsdc-line-strong);
  background: var(--dsdc-fill);
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 13px;
  padding: 6px 16px;
  border-radius: 10px;
  cursor: pointer;
}
.dsdc-send[data-primary="true"] { background: var(--dsdc-ink); border-color: var(--dsdc-ink); color: #fff; }
.dsdc-send:disabled { opacity: .5; cursor: default; }

.dsdc-files { display: flex; flex-wrap: wrap; gap: 6px; }
.dsdc-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  border: 1px solid var(--dsdc-line);
  background: var(--dsdc-fill);
  border-radius: 8px;
  padding: 3px 6px 3px 8px;
  font-size: 12px;
}
.dsdc-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-file-remove { appearance: none; border: 0; background: transparent; color: var(--dsdc-faint); cursor: pointer; font-size: 12px; padding: 0 2px; }
.dsdc-file-remove:hover { color: var(--dsdc-ink); }

.dsdc-drop {
  position: absolute;
  inset: 6px;
  border: 1px dashed var(--dsdc-line-strong);
  border-radius: 12px;
  background: rgba(244, 245, 248, .92);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--dsdc-muted);
  pointer-events: none;
}

.dsdc-foot { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.dsdc-stats-line { font-size: 11px; color: var(--dsdc-faint); font-variant-numeric: tabular-nums; }
.dsdc-hint { margin: 0; font-size: 11px; color: var(--dsdc-faint); }
.dsdc-error {
  margin: 0;
  font-size: 12px;
  color: #b42318;
  background: #fff5f4;
  border: 1px solid #f5d1cd;
  border-radius: 10px;
  padding: 8px 10px;
}

/* ---------- 选择浮层 ---------- */
.dsdc-picker {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(100% - 2px);
  z-index: 12;
  border: 1px solid var(--dsdc-line-strong);
  border-radius: 12px;
  background: #fff;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 260px;
  overflow: auto;
  box-shadow: 0 16px 40px rgba(15, 23, 42, .12);
}
.dsdc-picker-head { font-size: 11px; color: var(--dsdc-faint); padding: 2px 6px 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-picker-list { display: flex; flex-direction: column; }
.dsdc-picker-item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  color: var(--dsdc-ink);
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.dsdc-picker-item:hover { background: var(--dsdc-fill); }
/* 名字列不可被压缩：描述再长也只能占右侧剩余宽度并单行省略。 */
.dsdc-picker-name { flex: 0 1 auto; max-width: 52%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-picker-pin {
  flex: none;
  font-size: 10px;
  line-height: 1;
  padding: 2px 5px;
  border-radius: 999px;
  color: var(--dsdc-faint);
  background: var(--dsdc-fill);
  border: 1px solid var(--dsdc-line-strong);
}
.dsdc-picker-hint { color: var(--dsdc-faint); font-size: 11px; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; }
.dsdc-picker-item[data-pinned="true"] .dsdc-picker-name { font-weight: 600; }
.dsdc-picker-empty { margin: 6px 8px; font-size: 12px; color: var(--dsdc-faint); }

/* ---------- 选择卡：一次一题（对齐 DSH QuestionComposer） ---------- */
.dsdc-q {
  border: 1px solid var(--dsdc-line-strong, #D6D3CD);
  border-radius: 14px;
  background: #fff;
  display: flex;
  flex-direction: column;
  max-height: min(52vh, 440px);
  overflow: hidden;
}
.dsdc-q-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 12px 0 14px;
}
.dsdc-q-heading { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.dsdc-q-eyebrow {
  font-size: 10.5px; letter-spacing: .04em; text-transform: uppercase;
  color: var(--dsdc-faint, #A8A29E);
}
.dsdc-q-title { margin: 0; font-size: 13.5px; font-weight: 600; line-height: 1.45; color: var(--dsdc-ink, #1C1917); }
.dsdc-q-close {
  appearance: none; border: none; background: transparent; color: var(--dsdc-faint, #A8A29E);
  width: 22px; height: 22px; border-radius: 6px; flex: none; cursor: pointer;
  font-size: 15px; line-height: 1; display: grid; place-items: center; padding: 0;
}
.dsdc-q-close:hover { background: var(--dsdc-fill, #F5F3EF); color: var(--dsdc-ink, #1C1917); }
.dsdc-q-body {
  flex: 1 1 auto; min-height: 0; overflow-y: auto;
  display: flex; flex-direction: column; gap: 7px;
  padding: 8px 10px 4px;
}
.dsdc-q-detail { margin: 0; font-size: 12px; color: var(--dsdc-muted, #78716C); line-height: 1.55; white-space: pre-wrap; }
.dsdc-q-options { display: flex; flex-direction: column; gap: 6px; }
.dsdc-q-option {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  width: 100%;
  appearance: none;
  border: 1px solid var(--dsdc-line-strong, #D6D3CD);
  background: #FFFDFB;
  border-radius: 10px;
  padding: 8px 10px;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: border-color 120ms linear, background 120ms linear, box-shadow 120ms linear;
}
.dsdc-q-option:hover { border-color: var(--dsdc-ink, #1C1917); background: #FFFFFF; box-shadow: 0 2px 8px -6px rgba(28, 25, 23, .35); }
.dsdc-q-option[data-active="true"] {
  border-color: var(--dsdc-ink, #1C1917);
  background: var(--dsdc-fill, #F5F3EF);
  box-shadow: 0 0 0 1px var(--dsdc-ink, #1C1917) inset;
}
.dsdc-q-mark {
  width: 17px; height: 17px; margin-top: 1px; border-radius: 50%; flex: none;
  border: 1px solid var(--dsdc-line-strong, #D6D3CD); background: #fff;
  display: grid; place-items: center;
  font-size: 10px; font-weight: 600; color: var(--dsdc-faint, #A8A29E);
  font-variant-numeric: tabular-nums;
}
.dsdc-q-mark--check { border-radius: 5px; }
.dsdc-q-mark--edit { border-style: dashed; font-size: 10px; }
.dsdc-q-option[data-active="true"] .dsdc-q-mark {
  background: var(--dsdc-ink, #1C1917);
  border-color: var(--dsdc-ink, #1C1917);
  color: #FFFFFF;
}
.dsdc-q-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.dsdc-q-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dsdc-q-label { color: var(--dsdc-ink, #1C1917); font-weight: 500; line-height: 1.45; }
.dsdc-q-desc { color: var(--dsdc-faint, #A8A29E); font-size: 11.5px; line-height: 1.5; }
.dsdc-q-badge {
  font-size: 10px; line-height: 1; padding: 3px 5px; border-radius: 5px;
  color: #7C4A03; background: #FBF1DE; border: 1px solid #EFDDBB;
}
.dsdc-q-custom-row { display: flex; align-items: center; gap: 9px; }
.dsdc-q-custom {
  flex: 1 1 auto;
  min-width: 0;
  border: 1px solid var(--dsdc-line);
  border-radius: 9px;
  padding: 7px 10px;
  font: inherit;
  font-size: 12.5px;
  color: var(--dsdc-ink);
  background: #fff;
  outline: none;
  resize: none;
}
.dsdc-q-custom:focus { border-color: var(--dsdc-ink); }
.dsdc-q-custom--area { min-height: 56px; line-height: 1.5; }
.dsdc-q-foot {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 10px 10px;
  border-top: 1px solid var(--dsdc-line);
}
.dsdc-q-pager { display: flex; align-items: center; gap: 1px; flex: none; }
.dsdc-q-step {
  font-size: 11.5px; color: var(--dsdc-muted, #78716C); min-width: 42px; text-align: center;
  font-variant-numeric: tabular-nums;
}
.dsdc-q-nav {
  appearance: none; border: none; background: transparent; color: var(--dsdc-muted, #78716C);
  width: 20px; height: 20px; border-radius: 6px; padding: 0; cursor: pointer;
  font-size: 14px; line-height: 1; display: grid; place-items: center;
}
.dsdc-q-nav:hover:not(:disabled) { background: var(--dsdc-fill, #F5F3EF); color: var(--dsdc-ink, #1C1917); }
.dsdc-q-nav:disabled { opacity: .35; cursor: default; }
.dsdc-q-error { flex: 1 1 auto; min-width: 0; font-size: 11px; color: #B91C1C; }
.dsdc-q-actions { margin-left: auto; display: flex; gap: 6px; flex: none; }
.dsdc-btn {
  appearance: none;
  border: 1px solid var(--dsdc-line-strong);
  background: #fff;
  color: var(--dsdc-ink);
  font: inherit;
  font-size: 13px;
  padding: 6px 14px;
  border-radius: 9px;
  cursor: pointer;
}
.dsdc-btn[data-primary="true"] { background: var(--dsdc-ink); border-color: var(--dsdc-ink); color: #fff; }
.dsdc-btn:disabled { opacity: .45; cursor: default; }

/* ---------- 工作区面板（REA 模型） ---------- */
.dsdc-side {
  width: 320px;
  flex: none;
  border-left: 1px solid var(--dsdc-line);
  padding: 18px 0 0 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}
.dsdc-side-head { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: var(--dsdc-ink); }
.dsdc-side-head > span { flex: 1; }
.dsdc-side-empty { margin: 0; font-size: 12px; color: var(--dsdc-faint); }
.dsdc-side-list { display: flex; flex-direction: column; gap: 2px; }
.dsdc-ws-icon {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--dsdc-faint);
  font: inherit;
  font-size: 13px;
  line-height: 1;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  cursor: pointer;
  flex: none;
}
.dsdc-ws-icon:hover { background: var(--dsdc-fill); color: var(--dsdc-ink); }
.dsdc-ws-current { margin: 0; font-size: 11px; color: var(--dsdc-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-ws-new {
  appearance: none;
  border: 1px solid var(--dsdc-line);
  background: #fff;
  color: var(--dsdc-ink);
  font: inherit;
  font-size: 12.5px;
  padding: 8px 10px;
  border-radius: 9px;
  text-align: left;
  cursor: pointer;
}
.dsdc-ws-new:hover { background: var(--dsdc-fill); }
.dsdc-ws-search {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--dsdc-line);
  border-radius: 8px;
  padding: 6px 9px;
  font: inherit;
  font-size: 12px;
  color: var(--dsdc-ink);
  background: #fff;
}
.dsdc-ws-search:focus { outline: none; border-color: var(--dsdc-ink); }
.dsdc-ws-groups { display: flex; flex-direction: column; gap: 12px; }
.dsdc-ws-group { display: flex; flex-direction: column; gap: 4px; }
.dsdc-ws-group-head { display: flex; align-items: center; gap: 6px; }
.dsdc-ws-group-name { flex: 1; min-width: 0; font-size: 12px; font-weight: 600; color: var(--dsdc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-ws-count { font-size: 11px; color: var(--dsdc-faint); font-variant-numeric: tabular-nums; }
.dsdc-ws-list { display: flex; flex-direction: column; gap: 2px; }
.dsdc-ws-row { display: flex; align-items: flex-start; gap: 2px; border-radius: 8px; padding: 2px; }
.dsdc-ws-row[data-active="true"] { background: var(--dsdc-fill); }
.dsdc-ws-item {
  display: flex;
  flex-direction: column;
  gap: 1px;
  align-items: flex-start;
  flex: 1;
  min-width: 0;
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: left;
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.dsdc-ws-row { display: flex; align-items: flex-start; gap: 2px; border-radius: 8px; padding: 2px; }
.dsdc-ws-item:hover { background: var(--dsdc-fill); }
.dsdc-ws-item-title { max-width: 100%; font-size: 13px; color: var(--dsdc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-ws-item-meta { font-size: 11px; color: var(--dsdc-faint); }
.dsdc-ws-menu, .dsdc-ws-edit, .dsdc-ws-confirm {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px 8px 6px;
  border-radius: 8px;
  background: #fbfbfd;
}
.dsdc-ws-edit .dsdc-ws-search { flex: 1; min-width: 90px; }
.dsdc-ws-menu-item {
  appearance: none;
  border: 1px solid var(--dsdc-line);
  background: #fff;
  color: var(--dsdc-muted);
  font: inherit;
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.dsdc-ws-menu-item:hover { color: var(--dsdc-ink); border-color: var(--dsdc-line-strong); }
.dsdc-ws-menu-item[data-danger="true"] { color: #b42318; border-color: #f0cbc8; }
.dsdc-ws-hits { display: flex; flex-direction: column; gap: 2px; }
.dsdc-ws-hit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  text-align: left;
  padding: 6px 8px;
  border-radius: 7px;
  cursor: pointer;
}
.dsdc-ws-hit:hover { background: var(--dsdc-fill); }
.dsdc-ws-hit-title { font-size: 12px; color: var(--dsdc-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-ws-hit-snippet { font-size: 11px; color: var(--dsdc-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ---------- 轨迹 / 统计 ---------- */
.dsdc-trace { width: min(760px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 2px; }
.dsdc-trace-row {
  display: grid;
  grid-template-columns: 52px 110px 1fr;
  gap: 10px;
  align-items: baseline;
  font-size: 12px;
  padding: 7px 6px;
  border-bottom: 1px solid var(--dsdc-line);
}
.dsdc-trace-row[data-type="thinking"] { color: var(--dsdc-muted); }
.dsdc-trace-time { color: var(--dsdc-faint); font-variant-numeric: tabular-nums; }
.dsdc-trace-label { color: var(--dsdc-ink); font-weight: 600; }
.dsdc-trace-detail { color: var(--dsdc-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-empty { margin: 12px auto 0; color: var(--dsdc-faint); font-size: 13px; text-align: center; }
.dsdc-stats { width: min(760px, 100%); margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; }
.dsdc-stat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: 1px solid var(--dsdc-line);
  border-radius: 10px;
  padding: 10px 12px;
  background: #fff;
  font-size: 13px;
}
.dsdc-stat-label { color: var(--dsdc-muted); }
.dsdc-stat-value { color: var(--dsdc-ink); font-weight: 600; font-variant-numeric: tabular-nums; }

/* ---------- 对话内提问导航（首页与四个工位共用） ---------- */
.dsdc-qnav {
  --dsdc-qnav-dot: #9ba2ae;
  z-index: 14;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 4px 0; width: 14px;
}
.dsdc-qnav--slot { flex: none; align-self: center; position: relative; }
/* 工位消息流会比视口高很多：导航贴住页面滚动容器，始终停在视口左侧中部。 */
.dsdc-qnav--inline {
  position: sticky; top: calc(50vh - 27px); align-self: flex-start;
  flex: none; height: 54px; margin: 0 0 -54px -20px; padding: 0;
}
.dsdc-qnav-dot {
  position: relative; flex: none; width: 14px; height: 18px; padding: 0; border: 0;
  display: flex; align-items: center; justify-content: center;
  background: transparent; cursor: pointer;
}
.dsdc-qnav-dot::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%;
  background: var(--dsdc-qnav-dot);
  transition: width 140ms ease-out, height 140ms ease-out, background 140ms ease-out, box-shadow 140ms ease-out;
}
.dsdc-qnav-dot:hover::before { background: var(--dsdc-ink); }
.dsdc-qnav-dot[data-active="true"]::before {
  width: 9px; height: 9px; background: var(--dsdc-ink);
  box-shadow: 0 0 0 3px rgba(17, 24, 39, .08);
}
.dsdc-qnav-dot:disabled { cursor: default; opacity: .38; }
.dsdc-qnav-dot:disabled::before { background: var(--dsdc-qnav-dot); box-shadow: none; }
@media (prefers-reduced-motion: reduce) {
  .dsdc-qnav-dot::before { transition: none; }
}

/* 输入卡只占原宽度的 80% 并贴左：右侧 20% 留给浏览器页签；容器变窄时按比例收缩。 */
.dsdc-inline { width: min(608px, 80%); margin: 0 auto 0 0; display: flex; flex-direction: column; gap: 10px; transition: width 200ms ease-out; }
@media (prefers-reduced-motion: reduce) { .dsdc-inline { transition: none; } }
.dsdc-input-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  border: 1px solid var(--dsdc-line-strong);
  border-radius: 14px;
  background: #fff;
  padding: 10px 12px;
}
.dsdc-input-row .dsdc-input { min-height: 32px; }
.dsdc-input-actions { display: flex; align-items: center; }

/* ---------- 导出地点对话框（工位共用） ---------- */
.dsdc-modal-mask {
  position: fixed;
  inset: 0;
  z-index: 70;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(240, 243, 247, .42);
  backdrop-filter: blur(16px) saturate(130%);
}
.dsdc-modal {
  width: min(520px, 94vw);
  max-height: 86vh;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, .72);
  background: rgba(255, 255, 255, .94);
  box-shadow: 0 28px 70px rgba(15, 23, 42, .18);
}
.dsdc-modal-head { display: flex; align-items: center; gap: 10px; }
.dsdc-modal-head h3 { flex: 1; margin: 0; font-size: 16px; color: var(--dsd-text-1); }
.dsdc-modal-close {
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--dsd-text-3);
  font-size: 17px;
  cursor: pointer;
}
.dsdc-modal-close:hover { background: rgba(27, 26, 23, .06); color: var(--dsd-text-1); }
.dsdc-modal-hint, .dsdc-modal-note { margin: 0; font-size: 12px; color: var(--dsd-text-3); }
.dsdc-modal-items {
  margin: 0;
  padding: 8px 10px;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-radius: 10px;
  background: rgba(244, 243, 240, .7);
}
.dsdc-modal-items li {
  font-size: 11.5px;
  color: var(--dsd-text-2);
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .8);
  border: 1px solid rgba(27, 26, 23, .08);
}
.dsdc-modal-path { display: flex; align-items: center; gap: 8px; }
.dsdc-modal-path .dsdc-ws-search { flex: 1; }
.dsdc-modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 4px; }

@media (max-width: 980px) {
  .dsdc-side { display: none; }
  .dsdc-hero-title { font-size: 28px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsdc-turn-caret, .dsdc-chain[data-running="true"] .dsdc-chain-title::after { animation: none; }
}
`
