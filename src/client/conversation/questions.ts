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
 * 一道题的本地草稿：选了哪些、自由输入、是否整题跳过。
 *
 * 对齐 DeepSeek Harness `QuestionComposer` 的 `DraftAnswer`：题目一次只显示一道，
 * 但草稿按题号一一保留，翻页/回看都不丢已答内容。
 */
export interface QuestionDraft {
  selected: string[]
  custom: string
  skipped: boolean
}

/** 空草稿：未选、未输入、未跳过。 */
export function emptyDraft(): QuestionDraft {
  return { selected: [], custom: '', skipped: false }
}

/** 按题目数量建一组空草稿；顺序与题号一一对应。 */
export function draftsOf(questions: QuestionItemView[]): QuestionDraft[] {
  return questions.map(() => emptyDraft())
}

/** 这道题是否已给出答案（选项或自由输入，跳过不算答）。 */
export function draftAnswered(draft: QuestionDraft): boolean {
  return draft.selected.length > 0 || draft.custom.trim() !== ''
}

/** 这道题是否已处理完（答过或明确跳过）；只有它为真才允许往后走。 */
export function draftCompleted(draft: QuestionDraft): boolean {
  return draft.skipped || draftAnswered(draft)
}

/** 第一处没处理完的题号；全部处理完返回 -1（提交失败时用它回跳）。 */
export function firstIncomplete(drafts: QuestionDraft[]): number {
  return drafts.findIndex(draft => !draftCompleted(draft))
}

/** 点一个选项后的草稿：单选覆盖并清掉自由输入，多选在原有选中上切换。 */
export function draftAfterPick(question: QuestionItemView, draft: QuestionDraft, label: string): QuestionDraft {
  if (question.multiSelect !== true) return { selected: [label], custom: '', skipped: false }
  const selected = draft.selected.includes(label)
    ? draft.selected.filter(item => item !== label)
    : [...draft.selected, label]
  return { selected, custom: draft.custom, skipped: false }
}

/** 在自由输入框打字后的草稿：单选下自由输入顶掉选项，多选下两者并存。 */
export function draftAfterTyping(question: QuestionItemView, draft: QuestionDraft, value: string): QuestionDraft {
  return {
    selected: question.multiSelect === true ? draft.selected : [],
    custom: value,
    skipped: false,
  }
}

/** 把一道题的草稿折成答案：跳过发空选中，单选只留一个标签。 */
export function answerOf(question: QuestionItemView, draft: QuestionDraft): QuestionAnswer {
  if (draft.skipped) return { id: question.id, selected: [] }
  const custom = draft.custom.trim()
  const picked = question.multiSelect === true ? draft.selected : draft.selected.slice(0, 1)
  if (custom === '') return { id: question.id, selected: picked }
  return { id: question.id, selected: question.multiSelect === true ? picked : [], custom }
}

/** 整批答案：题号顺序与题目顺序一致，宿主按 id 回填。 */
export function answersOf(questions: QuestionItemView[], drafts: QuestionDraft[]): QuestionAnswer[] {
  return questions.map((question, index) => answerOf(question, drafts[index] ?? emptyDraft()))
}

/** 推荐项后缀：`(推荐)` / `（推荐）` / `(Recommended)`，只影响展示，不改答案值。 */
const RECOMMENDED = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/iu

/**
 * 拆出推荐标记。
 *
 * @param label - 选项原文；命中后缀时去掉尾注。
 */
export function parseRecommended(label: string): { label: string; recommended: boolean } {
  return RECOMMENDED.test(label)
    ? { label: label.replace(RECOMMENDED, ''), recommended: true }
    : { label, recommended: false }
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
