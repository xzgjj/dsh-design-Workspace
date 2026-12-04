/**
 * P27-2 新建演示文稿面板的玻璃样式（只作用于 `.dsd-new-*`，不外溢到骨架）。
 *
 * 约束：**尺寸不变**。按钮/输入高度、间距、面板宽度沿用旧面板（32/36px、gap 8/10），
 * 这里只改材质与动效：半透明玻璃 + 模糊 + 180ms 缓动；`prefers-reduced-motion` 下关闭动效。
 * 单独成文件是为了不和 `theme-panels.ts` 里已有的设计台规则混在一起，后续整块可替换。
 */

/** 卡片、分段控件、输入、主按钮四类材质的唯一定义处。 */
export const PPT_GLASS_CSS = `/* P27-2 新建演示文稿：液态玻璃 + 分段来源 */
.dsd-new-card[data-glass="true"] {
  position: relative;
  border-radius: 16px;
  border: 1px solid rgba(255, 255, 255, .72);
  background: rgba(255, 255, 255, .72);
  backdrop-filter: blur(20px) saturate(150%);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
  box-shadow: 0 1px 0 rgba(255, 255, 255, .9) inset, 0 18px 40px -24px rgba(28, 25, 23, .28);
  transition: box-shadow 180ms cubic-bezier(.2, .8, .2, 1);
}
.dsd-new-seg {
  display: flex; gap: 4px; padding: 4px;
  border: 1px solid var(--dsd-line); border-radius: 12px;
  background: rgba(255, 255, 255, .50);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}
.dsd-new-seg-btn {
  flex: 1 1 0; height: 32px; padding: 0 8px;
  border: 0; border-radius: 9px; background: transparent;
  color: var(--dsd-text-3); font: inherit; font-size: 12px; cursor: pointer;
  transition: background 180ms cubic-bezier(.2, .8, .2, 1), color 120ms linear,
    transform 180ms cubic-bezier(.2, .8, .2, 1);
}
.dsd-new-seg-btn:hover { color: var(--dsd-text-1); }
.dsd-new-seg-btn[data-active="true"] {
  background: #FFFFFF; color: var(--dsd-text-1);
  box-shadow: 0 1px 0 rgba(255, 255, 255, .9) inset, 0 6px 14px -10px rgba(28, 25, 23, .35);
}
.dsd-new-input {
  background: rgba(255, 255, 255, .62);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: border-color 160ms linear, box-shadow 160ms ease-out, background 160ms linear;
}
.dsd-new-input:focus-visible {
  outline: none;
  border-color: var(--dsd-focus);
  box-shadow: 0 0 0 3px rgba(47, 91, 255, .14);
  background: rgba(255, 255, 255, .92);
}
.dsd-new-link {
  align-self: flex-start; padding: 3px 10px;
  border: 1px solid var(--dsd-line); border-radius: 999px;
  background: rgba(255, 255, 255, .55);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: background 160ms linear, transform 160ms cubic-bezier(.2, .8, .2, 1);
}
.dsd-new-link:hover { background: #FFFFFF; transform: translateY(-1px); }
.dsd-new-cta { flex: 1 1 auto; justify-content: center; }
.dsd-new-cta:hover { transform: translateY(-1px); }
.dsd-new-cta:active { transform: translateY(0); }
@media (prefers-reduced-motion: reduce) {
  .dsd-new-card[data-glass="true"],
  .dsd-new-seg-btn,
  .dsd-new-input,
  .dsd-new-link,
  .dsd-new-cta { transition: none; }
  .dsd-new-cta:hover, .dsd-new-link:hover { transform: none; }
}
`
