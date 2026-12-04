/**
 * The `ask_user_question` protocol: one seam the workbench and the agent share.
 *
 * Mirrors `deepseek-harness/packages/interaction/user-questions` and
 * `.../tool-ask-user`: the tool name, its description, the parameter schema and
 * the answer shape are copied verbatim, because they decide how a model behaves
 * when it sees the tool. Only the dependency is swapped — upstream reads
 * `ctx.userQuestions`, here the caller injects a {@link QuestionChannel}.
 *
 * Failure surface: every rejected call is a {@link QuestionProtocolError} carrying
 * one of the nine codes in {@link QUESTION_ERROR_CODES}; the tool layer converts
 * that into a JSON result instead of throwing, so a refused question never kills a turn.
 */

/** Tool name, identical to the Harness so models and UIs agree on the identifier. */
export const ASK_USER_TOOL_NAME = 'ask_user_question'

/** Tool description, copied word for word from `tool-ask-user/src/index.ts`. */
export const ASK_USER_DESCRIPTION =
  'Ask the user a concise question when you need confirmation, a choice, or missing information before proceeding. ' +
  'Send one or more questions, each with a stable id that will be echoed in the answer.'

/** Closed error vocabulary for the question channel (independent of the 8 agent codes). */
export const QUESTION_ERROR_CODES = [
  'EMPTY_QUESTIONS',
  'BAD_INTENT',
  'NO_PROVIDER',
  'DUPLICATE_PROVIDER',
  'CALLER_NOT_LIVE',
  'ASK_ABORTED',
  'ASK_CANCELLED',
  'INVALID_ARGUMENTS',
  'INVALID_ANSWER',
] as const

export type QuestionErrorCode = (typeof QUESTION_ERROR_CODES)[number]

/** Protocol rejection: the code is what both the model and the UI branch on. */
export class QuestionProtocolError extends Error {
  readonly code: QuestionErrorCode

  constructor(message: string, code: QuestionErrorCode, cause?: unknown) {
    super(message)
    this.name = 'QuestionProtocolError'
    this.code = code
    if (cause !== undefined) this.cause = cause
  }
}

/** Narrowing helper that survives `instanceof` across module boundaries. */
export function isQuestionProtocolError(value: unknown): value is QuestionProtocolError {
  return value instanceof QuestionProtocolError
}

/** One selectable option. Recommendation is expressed only by position + label suffix. */
export interface AskUserQuestionOption {
  label: string
  description?: string
}

/** Presentation intent understood by capable UIs (currently only plan review). */
export interface AskUserQuestionIntent {
  kind: 'plan-review'
  approve: string
}

/** One question in a batch. */
export interface AskUserQuestionItem {
  id: string
  question: string
  header?: string
  detail?: string
  options?: AskUserQuestionOption[]
  /** Camel-cased internally; the wire field is `multi_select`. */
  multiSelect?: boolean
  intent?: AskUserQuestionIntent
}

/** One answer; `custom` overrides `selected` for single-select questions. */
export interface AskUserQuestionAnswer {
  id: string
  selected: string[]
  custom?: string
}

/** The batch a tool call returns to the model. */
export interface AskUserAnswerBatch {
  answers: AskUserQuestionAnswer[]
}

/** What the channel needs to wait on. */
export interface AskUserQuestionRequest {
  questions: AskUserQuestionItem[]
  signal?: AbortSignal
}

/** JSON Schema for `ask_user_question`, same field set as upstream. */
export const ASK_USER_PARAMETERS = {
  type: 'object',
  additionalProperties: false,
  properties: {
    questions: {
      type: 'array',
      minItems: 1,
      description: 'Questions to ask the user before continuing.',
      items: {
        type: 'object',
        additionalProperties: true,
        properties: {
          id: { type: 'string', description: 'Stable id for this question; echoed in the answer.' },
          question: { type: 'string', description: 'The specific question to ask the user.' },
          header: { type: 'string', description: 'Optional short heading for the question, such as "Confirm" or "Choose Mode".' },
          detail: { type: 'string', description: 'Optional supporting detail rendered with the question, kept out of option labels.' },
          options: {
            type: 'array',
            description: 'Optional choices to show the user. If you recommend one, put it first and append "(Recommended)" to that label.',
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                label: { type: 'string', description: 'Short user-facing option label.' },
                description: { type: 'string', description: 'One sentence explaining the tradeoff or impact.' },
              },
              required: ['label'],
            },
          },
          multi_select: {
            type: 'boolean',
            description: 'Whether the user may select more than one option. Defaults to false.',
          },
          intent: {
            type: 'object',
            description: 'Optional presentation intent for capable UIs; absent asks for the generic option list.',
            properties: {
              kind: { type: 'string', enum: ['plan-review'] },
              approve: { type: 'string' },
            },
            required: ['kind', 'approve'],
          },
        },
        required: ['id', 'question'],
      },
    },
  },
  required: ['questions'],
} as const

/**
 * One tool result.
 *
 * The tools runtime validates the value against {@link ASK_USER_OUTPUT_SCHEMA}
 * before rendering it, so the value must be an object. A refusal stays data
 * (`error`) instead of throwing, exactly like the web tools: the model reads the
 * code and the turn keeps running.
 */
export type AskUserToolResult =
  | { answers: AskUserQuestionAnswer[] }
  | { error: { name: string; code: QuestionErrorCode; message: string } }

/**
 * Output schema: either the answered batch, or a typed refusal.
 *
 * `answers` was previously required while the tool returned a JSON string,
 * which made the Harness reject every call with `"value" must be an object`.
 * Keeping both shapes optional is what lets a refused question return an object
 * without weakening the success shape.
 */
export const ASK_USER_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          selected: { type: 'array', items: { type: 'string' } },
          custom: { type: 'string' },
        },
        required: ['id', 'selected'],
      },
    },
    error: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string' },
        code: { type: 'string' },
        message: { type: 'string' },
      },
      required: ['code', 'message'],
    },
  },
} as const

/**
 * Normalise model arguments into request items and reject malformed shapes.
 *
 * The Harness relies on its tools runtime for this; the workbench has no such
 * runtime on the agent scope, so the check lives here under `INVALID_ARGUMENTS`.
 *
 * @param args - raw tool arguments.
 * @returns the normalised batch (`multi_select` → `multiSelect`).
 * @throws QuestionProtocolError `INVALID_ARGUMENTS` when any field is malformed.
 */
export function parseAskUserArgs(args: unknown): AskUserQuestionItem[] {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    throw new QuestionProtocolError('ask_user_question arguments must be an object', 'INVALID_ARGUMENTS')
  }
  const raw = (args as Record<string, unknown>).questions
  if (!Array.isArray(raw)) {
    throw new QuestionProtocolError('ask_user_question requires a questions array', 'INVALID_ARGUMENTS')
  }
  return raw.map((entry, index) => parseQuestion(entry, index))
}

/** Parse one question entry. */
function parseQuestion(entry: unknown, index: number): AskUserQuestionItem {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new QuestionProtocolError(`questions[${String(index)}] must be an object`, 'INVALID_ARGUMENTS')
  }
  const item = entry as Record<string, unknown>
  const id = nonEmptyString(item.id)
  const question = nonEmptyString(item.question)
  if (id === null) throw new QuestionProtocolError(`questions[${String(index)}].id is required`, 'INVALID_ARGUMENTS')
  if (question === null) {
    throw new QuestionProtocolError(`questions[${String(index)}].question is required`, 'INVALID_ARGUMENTS')
  }
  const multiSelect = item.multi_select
  if (multiSelect !== undefined && typeof multiSelect !== 'boolean') {
    throw new QuestionProtocolError(
      `questions[${String(index)}].multi_select must be a boolean`,
      'INVALID_ARGUMENTS',
    )
  }
  const parsed: AskUserQuestionItem = { id, question }
  const header = nonEmptyString(item.header)
  if (header !== null) parsed.header = header
  if (typeof item.detail === 'string' && item.detail.trim() !== '') parsed.detail = item.detail
  const options = parseOptions(item.options, index)
  if (options !== null) parsed.options = options
  if (multiSelect !== undefined) parsed.multiSelect = multiSelect
  const intent = parseIntent(item.intent, index)
  if (intent !== null) parsed.intent = intent
  return parsed
}

/** Parse the option list; absent or empty means "no options" (free-text answer). */
function parseOptions(value: unknown, index: number): AskUserQuestionOption[] | null {
  if (value === undefined) return null
  if (!Array.isArray(value)) {
    throw new QuestionProtocolError(`questions[${String(index)}].options must be an array`, 'INVALID_ARGUMENTS')
  }
  const options = value.map((entry, optionIndex) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new QuestionProtocolError(
        `questions[${String(index)}].options[${String(optionIndex)}] must be an object`,
        'INVALID_ARGUMENTS',
      )
    }
    const option = entry as Record<string, unknown>
    const label = nonEmptyString(option.label)
    if (label === null) {
      throw new QuestionProtocolError(
        `questions[${String(index)}].options[${String(optionIndex)}].label is required`,
        'INVALID_ARGUMENTS',
      )
    }
    const description = nonEmptyString(option.description)
    return description === null ? { label } : { label, description }
  })
  return options.length === 0 ? null : options
}

/** Parse the presentation intent; an unknown kind is refused rather than silently dropped. */
function parseIntent(value: unknown, index: number): AskUserQuestionIntent | null {
  if (value === undefined) return null
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new QuestionProtocolError(`questions[${String(index)}].intent must be an object`, 'INVALID_ARGUMENTS')
  }
  const intent = value as Record<string, unknown>
  if (intent.kind !== 'plan-review') {
    throw new QuestionProtocolError(
      `questions[${String(index)}].intent.kind must be "plan-review"`,
      'INVALID_ARGUMENTS',
    )
  }
  const approve = nonEmptyString(intent.approve)
  if (approve === null) {
    throw new QuestionProtocolError(`questions[${String(index)}].intent.approve is required`, 'INVALID_ARGUMENTS')
  }
  return { kind: 'plan-review', approve }
}

/**
 * Check semantic intent once the provider is known to exist.
 *
 * @throws QuestionProtocolError `BAD_INTENT` when `approve` names no option or `detail` is missing.
 */
export function assertIntents(questions: readonly AskUserQuestionItem[]): void {
  for (const item of questions) {
    const intent = item.intent
    if (intent === undefined) continue
    const approved = (item.options ?? []).some(option => option.label === intent.approve)
    if (!approved) {
      throw new QuestionProtocolError(
        `question ${item.id} declares intent ${intent.kind} whose approve label `
          + `${JSON.stringify(intent.approve)} names none of its options`,
        'BAD_INTENT',
      )
    }
    if (item.detail === undefined) {
      throw new QuestionProtocolError(
        `question ${item.id} declares intent ${intent.kind} without the detail it reviews`,
        'BAD_INTENT',
      )
    }
  }
}

/**
 * Validate a batch against the questions it claims to answer (port of `matchesQuestions`).
 *
 * Rules: same count, same ids in order, no duplicate labels inside a question,
 * `custom` non-blank, single-select with at most one label and never both
 * `custom` and `selected`, every label present in that question's options.
 */
export function validateAnswerBatch(
  questions: readonly AskUserQuestionItem[],
  answers: readonly AskUserQuestionAnswer[],
): boolean {
  if (answers.length !== questions.length) return false
  return answers.every((answer, index) => {
    const question = questions[index]
    if (question === undefined) return false
    if (answer.id !== question.id) return false
    const selected = answer.selected
    if (new Set(selected).size !== selected.length) return false
    const custom = answer.custom?.trim()
    if (custom !== undefined && custom === '') return false
    if (question.multiSelect !== true) {
      if (custom !== undefined && selected.length > 0) return false
      if (selected.length > 1) return false
    }
    const labels = new Set((question.options ?? []).map(option => option.label))
    return selected.every(label => labels.has(label))
  })
}

/**
 * Split the `(Recommended)` / `（推荐）` suffix for rendering without rewriting the value.
 *
 * @param label - raw option label.
 * @returns display label plus whether a badge should be shown.
 */
export function parseRecommendedLabel(label: string): { label: string; recommended: boolean } {
  const suffix = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i
  if (!suffix.test(label)) return { label, recommended: false }
  const stripped = label.replace(suffix, '')
  return { label: stripped === '' ? label : stripped, recommended: true }
}

/** Render the answer batch as the compact JSON the model sees (same as upstream `render`). */
export function renderAnswer(batch: AskUserAnswerBatch): string {
  return JSON.stringify({
    answers: batch.answers.map(answer => ({
      id: answer.id,
      selected: [...answer.selected],
      ...answer.custom === undefined ? {} : { custom: answer.custom },
    })),
  })
}

/**
 * Build the success value handed to the tools runtime.
 *
 * @param batch - the accepted answer batch.
 * @returns an object that matches the `answers` branch of the output schema.
 */
export function answerResult(batch: AskUserAnswerBatch): AskUserToolResult {
  return {
    answers: batch.answers.map(answer => ({
      id: answer.id,
      selected: [...answer.selected],
      ...answer.custom === undefined ? {} : { custom: answer.custom },
    })),
  }
}

/**
 * Build the refusal value. Tool failures stay data; the turn keeps running.
 *
 * @param caught - a {@link QuestionProtocolError} or any unexpected throw.
 * @returns an object that matches the `error` branch of the output schema.
 */
export function errorResult(caught: unknown): AskUserToolResult {
  return {
    error: {
      name: caught instanceof Error ? caught.name : 'Error',
      code: isQuestionProtocolError(caught) ? caught.code : 'NO_PROVIDER',
      message: caught instanceof Error ? caught.message : String(caught),
    },
  }
}

/**
 * Render one tool value as the compact JSON text the model reads.
 *
 * @param value - object already validated by the tools runtime.
 */
export function renderToolResult(value: unknown): string {
  return JSON.stringify(value)
}

/** Read a non-blank string field. */
function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}
