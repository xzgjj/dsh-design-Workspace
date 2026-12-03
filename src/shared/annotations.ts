/**
 * 网页批注的对外契约（P7）。
 *
 * 一条批注 = 一个"落点" + 一句说明。落点有两种明确模式：
 * - `region`：框选，记录归一化矩形；
 * - `point`：点选，记录一个点（宽高为 0），用于"就是这里"的精确指认。
 *
 * 坐标一律归一化到 0..1（相对被批注页面），这样换窗口宽度、导出长图、
 * 或换设备打开时都能落回同一处，不依赖像素与 DPR。
 */

/** 两种批注模式；`region` 需要框，`point` 只要点。 */
export const ANNOTATION_MODES = ['region', 'point'] as const
export type AnnotationMode = (typeof ANNOTATION_MODES)[number]

/** 归一化矩形；`point` 模式下 `w`/`h` 恒为 0。 */
export interface AnnotationBox {
  x: number
  y: number
  w: number
  h: number
}

/** 落点的几何 + 可读上下文（模型用它理解"批的是哪块"）。 */
export interface AnnotationAnchor {
  box: AnnotationBox
  /** 落点命中的元素选择器（best-effort；拿不到就不带）。 */
  selector?: string
  /** 落点命中的文本片段（裁剪到 200 字）。 */
  text?: string
}

/** 一条批注。 */
export interface Annotation {
  id: string
  /** 页面内自增编号，UI 徽标直接用；删除后不回收。 */
  seq: number
  projectId: string
  /** 网页文件名（如 `page.html`），同一工程可有多页。 */
  page: string
  mode: AnnotationMode
  anchor: AnnotationAnchor
  /** 用户说明；允许空串（纯位置批注）。 */
  note: string
  createdAt: string
}

/** `GET /annotations` 的响应体。 */
export interface AnnotationListView {
  projectId: string
  page: string
  items: Annotation[]
  /** 下一条批注的编号（= 历史最大 seq + 1）。 */
  nextSeq: number
}

/** `POST /annotations` 请求体。 */
export interface AnnotationCreateInput {
  projectId: string
  page: string
  mode: AnnotationMode
  anchor: AnnotationAnchor
  note?: string
}

/** 单文件最多保留的批注数；超出丢最旧（N-43）。 */
export const ANNOTATION_MAX = 200

/** 说明文本上限，防把整篇文档贴进来（N-44）。 */
export const ANNOTATION_NOTE_MAX = 2000
