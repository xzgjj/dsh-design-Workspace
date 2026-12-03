/**
 * 批注 HTTP 访问层（P7）：列表、新建、补写注释、删除。
 *
 * 只负责请求与错误归一化，不碰 DOM 也不碰 React；组件层因此不必关心
 * `ok/data/error` 的包装形状，只管拿结果或报文案。
 */

import type { Annotation, AnnotationListView, AnnotationMode } from '../../shared/annotations.js'
import type { FetchLike, FetchResponseLike, Translate } from '../types.js'

const API = '/des-design/api'

/** 一次落点的载荷；`note` 先留空，等用户决定写不写。 */
export interface CreateInput {
  mode: AnnotationMode
  box: { x: number; y: number; w: number; h: number }
  selector?: string
  text?: string
}

interface Envelope<T> {
  ok: boolean
  data?: T
  error?: { message: string }
}

/** 批注 API 面；`error` 为用户可读文案，成功时为 `undefined`。 */
export interface AnnotationApi {
  list(): Promise<{ items?: Annotation[]; error?: string }>
  create(input: CreateInput): Promise<{ item?: Annotation; error?: string }>
  save(id: string, note: string): Promise<{ item?: Annotation; error?: string }>
  remove(id: string): Promise<{ error?: string }>
}

/** 包一层 JSON 解析：网络异常与非 JSON 响应都折成 `error` 文案。 */
async function ask<T>(run: () => Promise<FetchResponseLike>, fallback: string): Promise<{ value?: T; error?: string }> {
  try {
    const response = await run()
    const body = (await response.json()) as Envelope<T>
    if (!body.ok || body.data === undefined) return { error: body.error?.message ?? fallback }
    return { value: body.data }
  } catch {
    return { error: fallback }
  }
}

/**
 * 绑定一个工程页面的批注 API。
 *
 * @param fetchImpl - 宿主注入的 fetch（测试可替换）。
 * @param t - 文案翻译。
 * @param ids - 工程 id 与页面名。
 */
export function createAnnotationApi(fetchImpl: FetchLike, t: Translate, ids: { projectId: string; page: string }): AnnotationApi {
  const query = `projectId=${encodeURIComponent(ids.projectId)}&page=${encodeURIComponent(ids.page)}`
  const json = { 'content-type': 'application/json' }

  return {
    async list() {
      const made = await ask<AnnotationListView>(() => fetchImpl(`${API}/annotations?${query}`, { cache: 'no-store' }), t('web.annotate.loadFailed'))
      return made.value === undefined ? { error: made.error } : { items: made.value.items }
    },
    async create(input) {
      const made = await ask<Annotation>(() => fetchImpl(`${API}/annotations`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({
          projectId: ids.projectId,
          page: ids.page,
          mode: input.mode,
          anchor: {
            box: input.box,
            ...(input.selector === undefined ? {} : { selector: input.selector }),
            ...(input.text === undefined ? {} : { text: input.text }),
          },
          note: '',
        }),
      }), t('web.annotate.createFailed'))
      return made.value === undefined ? { error: made.error } : { item: made.value }
    },
    async save(id, note) {
      const made = await ask<Annotation>(() => fetchImpl(`${API}/annotations`, {
        method: 'PATCH',
        headers: json,
        body: JSON.stringify({ projectId: ids.projectId, page: ids.page, id, note }),
      }), t('web.annotate.saveFailed'))
      return made.value === undefined ? { error: made.error } : { item: made.value }
    },
    async remove(id) {
      try {
        await fetchImpl(`${API}/annotations?${query}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        return {}
      } catch {
        return { error: t('web.annotate.deleteFailed') }
      }
    },
  }
}
