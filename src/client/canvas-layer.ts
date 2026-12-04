/**
 * 画布页的"页面层"决策（P30 命中层修复）。
 *
 * 背景：画布宿主 iframe 挂在 `.dsd-scroll` 里，画布页时被绝对定位铺满（`inset: 0`）。
 * 面板的页面层 `.dsd-page-enter` 带进入动画的 transform，会自建层叠上下文并盖在
 * 绝对定位宿主之上；它内部在画布页是空的，于是所有指针事件都落在这一层空 div 上，
 * iframe 里的菜单、按钮、画布全部点不动（用户感知为"点任何按钮没反应"）。
 *
 * 所以画布页整页就是宿主本身，不再叠页面层；其余页面保持原样，避免影响别的工位。
 *
 * @param pageId 当前页标识（与导航表一致）。
 * @returns 该页是否需要渲染 `.dsd-page-enter` 页面层。
 */
export function needsPageLayer(pageId: string): boolean {
  return pageId !== 'canvas'
}
