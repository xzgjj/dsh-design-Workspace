/**
 * 右侧网页预览与批注的样式（P7）。
 *
 * 两个视觉决定来自截图：
 * 1. 顶部一条窄栏显示"正在注释 · 地址"，模式切换是分段控件（当前模式实心）；
 * 2. 落点徽标是蓝色圆形数字，框选用淡蓝虚边——不引入第二种强调色。
 */

export const WEB_PREVIEW_CSS = `
.dsd-web-preview { position: relative; display: flex; flex-direction: column; height: 100%; min-height: 0; background: #FDFCFB; color: #1B1A17; font: 14px/1.6 Inter, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
.dsd-web-bar { display: flex; align-items: center; gap: 10px; height: 44px; flex: none; padding: 0 12px; border-bottom: 1px solid #EAE7E2; background: #FAF9F7; }
.dsd-web-bar-title { font-size: 12.5px; color: #706B64; }
.dsd-web-bar-url { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 11.5px/1.5 ui-monospace, Consolas, monospace; color: #767068; }
.dsd-anno-modes { display: flex; flex: none; border: 1px solid #DCD8D1; border-radius: 7px; overflow: hidden; }
.dsd-anno-mode { height: 26px; padding: 0 10px; border: 0; background: transparent; color: #3B3934; font: inherit; font-size: 12px; cursor: pointer; transition: background 120ms ease-out, color 120ms ease-out; }
.dsd-anno-mode + .dsd-anno-mode { border-left: 1px solid #DCD8D1; }
.dsd-anno-mode[data-active="true"] { background: #2F5BFF; color: #FFFFFF; }
.dsd-anno-mode[data-active="true"]::after { content: " ✓"; font-size: 10px; }
.dsd-anno-mode:focus-visible { outline: 2px solid #2F5BFF; outline-offset: -2px; }
.dsd-anno-count { flex: none; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: #EFEDE9; color: #3B3934; font: 11px/20px ui-monospace, Consolas, monospace; text-align: center; }
.dsd-anno-send { flex: none; height: 26px; padding: 0 12px; border: 1px solid #1B1A17; border-radius: 7px; background: #1B1A17; color: #FFFFFF; font: inherit; font-size: 12px; cursor: pointer; transition: opacity 120ms ease-out, background 120ms ease-out; }
.dsd-anno-send:disabled { opacity: .35; cursor: not-allowed; }
.dsd-anno-send[data-sent="true"] { background: #FFFFFF; color: #1B1A17; }
.dsd-anno-send:focus-visible { outline: 2px solid #2F5BFF; outline-offset: 2px; }
.dsd-web-body { position: relative; flex: 1; min-height: 0; }
.dsd-web-frame { display: block; width: 100%; height: 100%; border: 0; background: #FFFFFF; }
.dsd-web-preview[data-mode="region"] .dsd-web-frame { cursor: crosshair; }
.dsd-web-preview[data-mode="point"] .dsd-web-frame { cursor: pointer; }
.dsd-anno-bubble { position: absolute; left: 12px; bottom: 12px; display: flex; align-items: center; gap: 8px; max-width: calc(100% - 24px); padding: 8px 10px; border: 1px solid #DCD8D1; border-radius: 10px; background: #FFFFFF; box-shadow: 0 10px 30px rgba(0,0,0,.12); }
.dsd-anno-bubble-title { flex: none; font-size: 12px; color: #706B64; }
.dsd-anno-input { flex: 1; min-width: 120px; height: 28px; padding: 0 8px; border: 1px solid #EAE7E2; border-radius: 6px; background: #FDFCFB; color: #1B1A17; font: inherit; font-size: 13px; }
.dsd-anno-input:focus { outline: 2px solid #2F5BFF; outline-offset: 0; }
.dsd-anno-confirm, .dsd-anno-drop { flex: none; width: 28px; height: 28px; border: 0; border-radius: 14px; cursor: pointer; font-size: 14px; }
.dsd-anno-confirm { background: #2F5BFF; color: #FFFFFF; }
.dsd-anno-drop { background: #F4F3F0; color: #706B64; }
`
