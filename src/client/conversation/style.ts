/**
 * 对话壳样式（`dsdc-` 前缀，与工位/主题的 `dsd-` 互不覆盖）。
 *
 * 两条硬指标来自设计稿：正文与输入框同宽（720px）居中；右侧会话面板展开时
 * 挤压正文，不覆盖输入框。
 */

export const CONVERSATION_CSS = `
.dsdc-root { display: flex; flex-direction: column; min-height: calc(100vh - 148px); max-width: 1120px; margin: 0 auto; }
.dsdc-head { display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 4px; border-bottom: 1px solid var(--dsd-line, #e6e8ee); }
.dsdc-tabs { display: flex; gap: 4px; }
.dsdc-tab { appearance: none; border: 0; background: transparent; color: var(--dsd-muted, #6b7280); font-size: 13px; padding: 6px 12px; border-radius: 8px; cursor: pointer; }
.dsdc-tab[data-active="true"] { background: var(--dsd-fill, #f2f4f8); color: var(--dsd-ink, #111827); font-weight: 600; }
.dsdc-side-toggle { margin-left: auto; appearance: none; border: 1px solid var(--dsd-line, #e6e8ee); background: #fff; color: var(--dsd-muted, #6b7280); font-size: 12px; padding: 5px 10px; border-radius: 8px; cursor: pointer; }
.dsdc-body { flex: 1; display: flex; gap: 16px; padding: 20px 4px 8px; min-height: 0; }
.dsdc-thread { width: min(720px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
.dsdc-turn { display: flex; flex-direction: column; gap: 6px; }
.dsdc-turn[data-role="user"] { align-items: flex-end; }
.dsdc-turn-head { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--dsd-muted, #9aa1ad); }
.dsdc-turn-who { font-weight: 600; color: var(--dsd-ink, #374151); }
.dsdc-turn-body { max-width: 100%; padding: 12px 14px; border-radius: 12px; background: var(--dsd-fill, #f5f6f9); border: 1px solid var(--dsd-line, #eceef3); font-size: 14px; line-height: 1.65; white-space: pre-wrap; word-break: break-word; color: var(--dsd-ink, #1f2937); }
.dsdc-turn[data-role="user"] .dsdc-turn-body { background: #fff; border-color: var(--dsd-line-strong, #d9dde6); }
.dsdc-turn[data-live="true"] .dsdc-turn-body { border-style: dashed; }
.dsdc-empty { margin: 12px auto 0; color: var(--dsd-muted, #9aa1ad); font-size: 13px; text-align: center; }
.dsdc-composer { width: min(720px, 100%); margin: 0 auto; padding: 12px 0 20px; display: flex; flex-direction: column; gap: 8px; }
.dsdc-input-row { display: flex; align-items: flex-end; gap: 10px; border: 1px solid var(--dsd-line-strong, #d9dde6); border-radius: 14px; background: #fff; padding: 10px 12px; }
.dsdc-input { flex: 1; border: 0; outline: none; resize: none; font: inherit; font-size: 14px; line-height: 1.6; color: var(--dsd-ink, #1f2937); background: transparent; }
.dsdc-input-actions { display: flex; align-items: center; }
.dsdc-btn { appearance: none; border: 1px solid var(--dsd-line-strong, #d9dde6); background: #fff; color: var(--dsd-ink, #1f2937); font-size: 13px; padding: 7px 14px; border-radius: 10px; cursor: pointer; }
.dsdc-btn[data-primary="true"] { background: var(--dsd-ink, #111827); border-color: var(--dsd-ink, #111827); color: #fff; }
.dsdc-btn:disabled { opacity: .45; cursor: default; }
.dsdc-hint { margin: 0; font-size: 11px; color: var(--dsd-muted, #9aa1ad); }
.dsdc-error { margin: 0; font-size: 12px; color: #b42318; background: #fff5f4; border: 1px solid #f5d1cd; border-radius: 10px; padding: 8px 10px; }
.dsdc-side { width: 288px; flex: none; border-left: 1px solid var(--dsd-line, #e6e8ee); padding-left: 16px; display: flex; flex-direction: column; gap: 10px; }
.dsdc-side-head { font-size: 12px; font-weight: 600; color: var(--dsd-ink, #374151); }
.dsdc-side-row { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--dsd-muted, #9aa1ad); }
.dsdc-stats { width: min(720px, 100%); margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
.dsdc-stat-row { display: flex; align-items: center; justify-content: space-between; border: 1px solid var(--dsd-line, #eceef3); border-radius: 10px; padding: 10px 12px; background: #fff; font-size: 13px; }
.dsdc-stat-label { color: var(--dsd-muted, #6b7280); }
.dsdc-stat-value { color: var(--dsd-ink, #111827); font-weight: 600; font-variant-numeric: tabular-nums; }
.dsdc-trace { width: min(720px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 4px; }
.dsdc-trace-row { display: grid; grid-template-columns: 52px 120px 1fr; gap: 10px; align-items: baseline; font-size: 12px; padding: 6px 8px; border-bottom: 1px dashed var(--dsd-line, #eceef3); }
.dsdc-trace-time { color: var(--dsd-muted, #9aa1ad); font-variant-numeric: tabular-nums; }
.dsdc-trace-label { color: var(--dsd-ink, #374151); font-weight: 600; }
.dsdc-trace-detail { color: var(--dsd-muted, #6b7280); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsdc-inline { width: min(720px, 100%); margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
@media (max-width: 980px) { .dsdc-side { display: none; } }
`
