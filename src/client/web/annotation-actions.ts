/**
 * 批注动作（P17）：建/补写/删/发送。
 *
 * 这里只依赖端口与一个状态出口（`ActionSink`），不碰 React 与 DOM；
 * preview-tab 因此只负责渲染与 effect 编排，动作可被单测直接调用。
 */

import type { Annotation } from '../../shared/annotations.js'
import type { Setter } from '../types.js'
import type { AnnotationCreateInput, AnnotationDispatchPort, AnnotationStorePort } from './ports.js'

/** 气泡状态：编号锁定，只改文案。 */
export interface Bubble {
  id: string
  note: string
  seq: number
}

/** 动作的状态出口；集中成对象，避免每个动作各抓五个 setter。 */
export interface ActionSink {
  items: (next: Annotation[] | ((previous: Annotation[]) => Annotation[])) => void
  bubble: Setter<Bubble | null>
  error: Setter<string>
  sent: Setter<boolean>
  busy: Setter<boolean>
}

/** 落一点：成功后立刻显示气泡，失败只报文案不改列表。 */
export async function createAndReveal(store: AnnotationStorePort, input: AnnotationCreateInput, sink: ActionSink): Promise<void> {
  const made = await store.create(input)
  const item = made.item
  if (item === undefined) {
    sink.error(made.error ?? '')
    return
  }
  sink.items(current => [...current, item])
  sink.bubble({ id: item.id, note: '', seq: item.seq })
  sink.sent(false)
  sink.error('')
}

/** 补写注释：PATCH 后按 id 替换那一条，序号不变。 */
export async function saveBubble(store: AnnotationStorePort, bubble: Bubble, sink: ActionSink): Promise<void> {
  const made = await store.save(bubble.id, bubble.note)
  const item = made.item
  if (item === undefined) {
    sink.error(made.error ?? '')
    return
  }
  sink.items(current => current.map(row => (row.id === item.id ? item : row)))
  sink.bubble(null)
  sink.sent(false)
  sink.error('')
}

/** 删除一条：气泡若正指着它，一并关掉。 */
export async function dropItem(store: AnnotationStorePort, id: string, bubble: Bubble | null, sink: ActionSink): Promise<void> {
  const made = await store.remove(id)
  if (made.error !== undefined) {
    sink.error(made.error)
    return
  }
  sink.items(current => current.filter(row => row.id !== id))
  if (bubble?.id === id) sink.bubble(null)
  sink.sent(false)
  sink.error('')
}

/**
 * 清空当前页的全部批注：逐条删除，失败时只移除已删成功的那些。
 *
 * 不做"一条失败就回滚"的假事务：服务端每条独立，回滚反而会留下幽灵条目。
 */
export async function dropAll(store: AnnotationStorePort, items: readonly Annotation[], sink: ActionSink): Promise<void> {
  if (items.length === 0) return
  const removed = new Set<string>()
  for (const item of items) {
    const made = await store.remove(item.id)
    if (made.error !== undefined) {
      sink.items(current => current.filter(row => !removed.has(row.id)))
      sink.bubble(null)
      sink.error(made.error)
      return
    }
    removed.add(item.id)
  }
  sink.items([])
  sink.bubble(null)
  sink.sent(false)
  sink.error('')
}

/**
 * 发送给助手：成功标"已发送"，失败保留批注并显示原因。
 *
 * 空提示词不发（按钮本应禁用，这里再兜一层，避免误调用发出空消息）。
 */
export async function sendBrief(dispatch: AnnotationDispatchPort, brief: string, sink: ActionSink): Promise<void> {
  if (brief.trim() === '') {
    sink.error('没有可发送的批注')
    return
  }
  sink.busy(true)
  sink.sent(false)
  try {
    const result = await dispatch(brief)
    if (!result.ok) {
      sink.error(result.message)
      return
    }
    sink.sent(true)
    sink.error('')
  } finally {
    sink.busy(false)
  }
}
