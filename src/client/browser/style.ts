/**
 * 浏览器面板样式（P26）。
 *
 * 与 `web/style.ts` 的分工：那份是宿主页签（浏览器/批注一体栏），
 * 这份是工位停靠列（浏览器工具栏 + 批注栏两行）。批注徽标/气泡沿用页签那份，
 * 不在这里重复定义。
 *
 * 顺序硬约束：chrome → annotation → content；批注栏永远在 iframe 上方。
 */

export const BROWSER_CSS = `
.dsd-browser { display: flex; flex-direction: column; min-height: 0; height: 100%; background: #FDFCFB; color: #1B1A17; font: 14px/1.6 Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
.dsd-browser-chrome { display: flex; align-items: center; gap: 8px; flex: none; padding: 8px 10px; border-bottom: 1px solid #EAE7E2; background: #FAF9F7; }
.dsd-browser-icon { flex: none; width: 28px; height: 28px; display: grid; place-items: center; border: 1px solid #DCD8D1; border-radius: 7px; background: #FFFFFF; color: #3B3934; font: inherit; font-size: 14px; cursor: pointer; }
.dsd-browser-icon:hover { background: #F4F3F0; }
.dsd-browser-icon:focus-visible { outline: 2px solid #2F5BFF; outline-offset: 1px; }
.dsd-browser-address { flex: 1; min-width: 0; height: 30px; padding: 0 10px; border: 1px solid #EAE7E2; border-radius: 7px; background: #FFFFFF; color: #3B3934; font: 12px/1.4 ui-monospace, Consolas, monospace; }
.dsd-browser-address:focus { outline: 2px solid #2F5BFF; outline-offset: 0; }
.dsd-browser-go { flex: none; height: 28px; padding: 0 10px; border: 1px solid #DCD8D1; border-radius: 7px; background: #FFFFFF; color: #1B1A17; font: inherit; font-size: 12px; cursor: pointer; }
.dsd-browser-go:hover { background: #F4F3F0; }
.dsd-browser-zoom { flex: none; display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid #EAE7E2; border-radius: 8px; background: #FFFFFF; }
.dsd-browser-zoom .dsd-browser-icon { width: 24px; height: 24px; border: 0; background: transparent; }
.dsd-browser-zoom-value { min-width: 46px; height: 24px; padding: 0 4px; border: 0; background: transparent; color: #3B3934; font: 11px/24px ui-monospace, Consolas, monospace; cursor: pointer; }
.dsd-anno-bar { display: flex; align-items: center; gap: 8px; flex: none; padding: 6px 10px; border-bottom: 1px solid #EAE7E2; background: #FDFCFB; }
.dsd-anno-toggle { flex: none; height: 26px; padding: 0 10px; border: 1px solid #DCD8D1; border-radius: 7px; background: #FFFFFF; color: #3B3934; font: inherit; font-size: 12px; cursor: pointer; }
.dsd-anno-toggle[aria-pressed="true"] { border-color: #1B1A17; background: #1B1A17; color: #FFFFFF; }
.dsd-anno-toggle:disabled { opacity: .45; cursor: not-allowed; }
.dsd-anno-bar .dsd-anno-mode:disabled { opacity: .4; cursor: not-allowed; }
.dsd-anno-clear { flex: none; height: 26px; padding: 0 10px; border: 1px solid #EAE7E2; border-radius: 7px; background: transparent; color: #706B64; font: inherit; font-size: 12px; cursor: pointer; }
.dsd-anno-clear:disabled { opacity: .4; cursor: not-allowed; }
.dsd-anno-hint { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: #767068; }
.dsd-browser-error { flex: none; margin: 0; padding: 6px 10px; border-bottom: 1px solid #F3C9C4; background: #FDF4F3; color: #DC2626; font-size: 12px; }
.dsd-browser-viewport { flex: 1; min-height: 0; overflow: auto; position: relative; background: #FFFFFF; }
.dsd-browser-frame { display: block; border: 0; background: #FFFFFF; }
.dsd-browser-empty { flex: 1; display: grid; place-items: center; background: #FFFFFF; color: #767068; font-size: 13px; }
.dsd-browser-empty-hint { padding: 10px 14px; border: 1px dashed #EAE7E2; border-radius: 8px; background: #FDFCFB; }
`
