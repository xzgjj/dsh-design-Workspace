/**
 * `ask_user_question` 的客户端：拉待答问题、回传答案。
 *
 * 协议由宿主定义（`question/requested` / `question/resolved`），这里只做
 * "轮询 + 组答案 + 发送"，不把选择题逻辑塞进渲染层。
 */

import { normalizeQuestions, type PendingQuestionView, type QuestionItemView } from '../../shared/chat-view.js'
import type { FetchLike } from '../types.js'
import { REA_PREFIX } from '../../shared/api-paths.js'

const PREFIX = REA_PREFIX

/** 一条答案；单选时 `selected` 只有一个，`custom` 覆盖它。 */
export interface QuestionAnswer {
  id: string
  selected: string[]
  custom?: string
}

export interface QuestionsClient {
  /** 当前会话等待回答的问题；没有则空数组。 */
  pending(conversationId: string): Promise<PendingQuestionView[]>
  /** 回传答案；`cancelled` 时只发关闭信号。 */
  respond(conversationId: string, rpcId: string, answers: QuestionAnswer[], cancelled?: boolean): Promise<boolean>
}

/**
 * 把界面选择折成答案批次。
 *
 * 单选优先 `custom`；多选保留全部 `selected`。没有选择的题不提交，
 * 由界面禁用"确定"按钮。
 */
export function buildAnswers(
  questions: QuestionItemView[],
  selected: Record<string, string[]>,
  custom: Record<string, string> = {},
): QuestionAnswer[] {
  const answers: QuestionAnswer[] = []
  for (const question of questions) {
    const customText = (custom[question.id] ?? '').trim()
    const picks = (selected[question.id] ?? []).filter(label => label !== '')
    if (customText !== '') {
      answers.push({ id: question.id, selected: question.multiSelect ? picks : [], custom: customText })
      continue
    }
    if (picks.length === 0) continue
    answers.push({ id: question.id, selected: question.multiSelect ? picks : [picks[0] as string] })
  }
  return answers
}

/** 是否每道题都已有答案（自由输入也算）。 */
export function isComplete(
  questions: QuestionItemView[],
  selected: Record<string, string[]>,
  custom: Record<string, string> = {},
): boolean {
  return questions.every(question => {
    const typed = (custom[question.id] ?? '').trim() !== ''
    const picked = (selected[question.id] ?? []).length > 0
    return typed || picked
  })
}

/**
 * 创建问题客户端。
 *
 * @param deps.fetchImpl - 宿主或测试注入的 fetch。
 */
export function createQuestionsClient(deps: { fetchImpl: FetchLike }): QuestionsClient {
  const pending = async (conversationId: string): Promise<PendingQuestionView[]> => {
    if (conversationId === '') return []
    const response = await deps.fetchImpl(
      `${PREFIX}/questions?conversation=${encodeURIComponent(conversationId)}`,
      { cache: 'no-store' },
    )
    if (!response.ok) return []
    const payload = (await response.json()) as { ok?: boolean; data?: unknown } | null
    return payload?.ok === true ? normalizeQuestions(payload.data) : []
  }

  const respond = async (
    conversationId: string,
    rpcId: string,
    answers: QuestionAnswer[],
    cancelled = false,
  ): Promise<boolean> => {
    const response = await deps.fetchImpl(`${PREFIX}/questions/respond`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(cancelled
        ? { conversationId, rpcId, cancelled: true }
        : { conversationId, rpcId, answer: { answers } }),
    })
    if (!response.ok) return false
    const payload = (await response.json()) as { ok?: boolean; data?: { accepted?: boolean } } | null
    return payload?.ok === true && payload.data?.accepted !== false
  }

  return { pending, respond }
}
