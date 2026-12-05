/** 对话页样式分片：style-conversation-panels（由 style.ts 按分节顺序拼接，顺序即层叠顺序）。 */

export const CSS = `/* ---------- 工作区面板（REA 模型） ---------- */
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
