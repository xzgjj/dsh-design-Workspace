/**
 * 网页域的对外端口（P17）。
 *
 * web 域只认两个端口：
 * - `AnnotationStorePort`：批注的读写（实现是 anno-api，走现有 /annotations）；
 * - `AnnotationDispatchPort`：把一段提示词交给对话域（实现由 entry 注入）。
 *
 * 这样 preview-tab 不 import 任何 conversation 模块，也不直拼 /rea/chat，
 * 将来换对话实现或换批注仓储只改装配点。
 */

import type { Annotation, AnnotationMode } from '../../shared/annotations.js'

/** 一次落点的输入；说明留空，等用户补写。 */
export interface AnnotationCreateInput {
  mode: AnnotationMode
  box: { x: number; y: number; w: number; h: number }
  selector?: string
  text?: string
}

/** 批注仓储端口；`error` 是用户可读文案，成功时为 undefined。 */
export interface AnnotationStorePort {
  list(): Promise<{ items?: Annotation[]; error?: string }>
  create(input: AnnotationCreateInput): Promise<{ item?: Annotation; error?: string }>
  save(id: string, note: string): Promise<{ item?: Annotation; error?: string }>
  remove(id: string): Promise<{ error?: string }>
}

/** 发送结果：成功时 message 为空；失败必须给可读原因。 */
export interface DispatchResult {
  ok: boolean
  message: string
}

/** 发送端口：输入是一段已成形的提示词，输出只有成败与原因。 */
export type AnnotationDispatchPort = (brief: string) => Promise<DispatchResult>
