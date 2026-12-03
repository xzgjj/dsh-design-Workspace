/**
 * 画布文档的对外形状（P8）。
 *
 * 放在 `shared` 里是因为宿主服务、iframe 应用、测试都要用它；
 * `elements` 保持 `unknown[]`，本插件不复制 Excalidraw 的元素模型。
 */

/** Excalidraw 画布快照。 */
export interface CanvasDocument {
  elements: unknown[]
  appState: Record<string, unknown>
  updatedAt?: string
}
