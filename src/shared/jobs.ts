/**
 * 异步导出任务（S5）的契约：宿主队列与工位客户端共用一份形状。
 *
 * 状态机只有五态；`result` 在 done 之前为 null，`error` 在 failed 之前为 null。
 */

export type ExportJobState = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

/** 任务结果：接口层只透传，具体形状由 adapter 决定。 */
export interface ExportJobView {
 id: string
 projectId: string
 state: ExportJobState
 enqueuedAt: number
 startedAt: number | null
 endedAt: number | null
 result: unknown
 error: string | null
}
