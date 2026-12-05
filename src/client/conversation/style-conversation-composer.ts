/** 对话页样式分片：style-conversation-composer（由 style.ts 按分节顺序拼接，顺序即层叠顺序）。 */

export const CSS = `/* ---------- 输入器 ---------- */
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

`
