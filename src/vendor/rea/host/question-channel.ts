/**
 * One question channel per conversation, plus the agent-scoped tool that drives it.
 *
 * The Harness keeps its pending questions in `host/apiproxy` and streams
 * `question/requested` / `question/resolved` over its own transport. The workbench
 * has no such bus, so the channel owns the table and exposes two surfaces instead:
 * `subscribe` (push, for a caller that already streams) and `pendingFrames` (pull,
 * used by `GET /rea/api/questions`). The protocol stays the same either way.
 *
 * Failure surface: nothing here throws into the agent loop. Tool failures come
 * back as `{ error: { name, code, message } }` JSON, matching `web-tools.ts`.
 */

import {
  ASK_USER_DESCRIPTION,
  ASK_USER_OUTPUT_SCHEMA,
  ASK_USER_PARAMETERS,
  ASK_USER_TOOL_NAME,
  QuestionProtocolError,
  assertIntents,
  isQuestionProtocolError,
  parseAskUserArgs,
  renderAnswer,
  validateAnswerBatch,
  type AskUserAnswerBatch,
  type AskUserQuestionAnswer,
  type AskUserQuestionItem,
  type QuestionErrorCode,
} from './user-questions.js'

/** Wire frames, identical to the Harness `question/*` events. */
export type QuestionFrame =
  | { type: 'question/requested'; conversationId: string; rpcId: string; questions: AskUserQuestionItem[] }
  | { type: 'question/resolved'; conversationId: string; rpcId: string; outcome: 'answered' | 'cancelled' }

/** A user's response to one frame. `ok:false` means "close the card". */
export type QuestionResponse =
  | { ok: true; answer: AskUserAnswerBatch }
  | { ok: false; code: 'cancelled' }

/** Receipt for `respond`; `bad-response` keeps the entry so a UI can re-answer. */
export type QuestionReceipt =
  | { accepted: true }
  | { accepted: false; reason: 'not-pending' | 'bad-response' }

/** One outstanding question frame. */
interface PendingQuestion {
  rpcId: string
  conversationId: string
  questions: AskUserQuestionItem[]
  resolve(answer: AskUserAnswerBatch): void
  reject(error: QuestionProtocolError): void
  signal?: AbortSignal
  onAbort?: () => void
}

/**
 * The pending-question table for a single conversation.
 *
 * Port of the Harness `PendingQuestion` map: `claim` deletes the entry *before*
 * settling, so the first responder wins and a late one gets `not-pending`.
 */
export class QuestionChannel {
  private readonly pending = new Map<string, PendingQuestion>()
  private readonly listeners = new Set<(frame: QuestionFrame) => void>()
  private readonly conversationId: string
  private readonly newId: () => string
  private seq = 0

  constructor(conversationId: string, newId?: () => string) {
    this.conversationId = conversationId
    this.newId =
      newId ??
      (() => {
        this.seq += 1
        return `q-${Date.now().toString(36)}-${String(this.seq)}`
      })
  }

  /** Number of questions waiting for an answer. */
  get pendingCount(): number {
    return this.pending.size
  }

  /** Subscribe to frames; returns the unsubscribe function. */
  subscribe(listener: (frame: QuestionFrame) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Outstanding frames, newest last; used by the pull transport. */
  pendingFrames(): QuestionFrame[] {
    return [...this.pending.values()].map(entry => ({
      type: 'question/requested',
      conversationId: entry.conversationId,
      rpcId: entry.rpcId,
      questions: entry.questions,
    }))
  }

  /**
   * Broadcast one batch and wait for it.
   *
   * @param request - questions plus the turn's abort signal.
   * @returns the accepted answer batch.
   * @throws QuestionProtocolError `EMPTY_QUESTIONS`, `BAD_INTENT`, `ASK_ABORTED`.
   */
  ask(request: { questions: AskUserQuestionItem[]; signal?: AbortSignal }): Promise<AskUserAnswerBatch> {
    return new Promise<AskUserAnswerBatch>((resolve, reject) => {
      if (request.signal?.aborted === true) {
        reject(new QuestionProtocolError('ask_user_question was aborted before the user answered', 'ASK_ABORTED'))
        return
      }
      if (request.questions.length === 0) {
        reject(new QuestionProtocolError('ask_user_question requires at least one question', 'EMPTY_QUESTIONS'))
        return
      }
      try {
        assertIntents(request.questions)
      } catch (error) {
        reject(error instanceof Error ? error : new QuestionProtocolError(String(error), 'BAD_INTENT'))
        return
      }
      const rpcId = this.claimId()
      const entry: PendingQuestion = {
        rpcId,
        conversationId: this.conversationId,
        questions: request.questions,
        resolve,
        reject,
      }
      if (request.signal !== undefined) {
        const signal = request.signal
        const onAbort = (): void => {
          this.claim(entry, 'cancelled')
          reject(new QuestionProtocolError('ask_user_question was aborted before the user answered', 'ASK_ABORTED'))
        }
        entry.signal = signal
        entry.onAbort = onAbort
        signal.addEventListener('abort', onAbort, { once: true })
      }
      this.pending.set(rpcId, entry)
      this.emit({
        type: 'question/requested',
        conversationId: this.conversationId,
        rpcId,
        questions: request.questions,
      })
    })
  }

  /**
   * Settle one pending question.
   *
   * @param rpcId - frame id from `question/requested`.
   * @param response - the answer batch, or a close signal.
   * @returns whether the response was accepted.
   */
  respond(rpcId: string, response: QuestionResponse): QuestionReceipt {
    const entry = this.pending.get(rpcId)
    if (entry === undefined) return { accepted: false, reason: 'not-pending' }
    if (!response.ok) {
      this.claim(entry, 'cancelled')
      entry.reject(new QuestionProtocolError('the user cancelled ask_user_question', 'ASK_CANCELLED'))
      return { accepted: true }
    }
    if (!validateAnswerBatch(entry.questions, response.answer.answers)) {
      return { accepted: false, reason: 'bad-response' }
    }
    this.claim(entry, 'answered')
    entry.resolve(response.answer)
    return { accepted: true }
  }

  /** Reject everything still pending; used when a turn or the plugin goes away. */
  cancelAll(message = 'web user-questions provider was disposed'): void {
    for (const entry of [...this.pending.values()]) {
      this.claim(entry, 'cancelled')
      entry.reject(new QuestionProtocolError(message, 'ASK_ABORTED'))
    }
  }

  /** Delete first, then settle: the first claim wins and nothing settles twice. */
  private claim(entry: PendingQuestion, outcome: 'answered' | 'cancelled'): void {
    this.pending.delete(entry.rpcId)
    if (entry.signal !== undefined && entry.onAbort !== undefined) {
      entry.signal.removeEventListener('abort', entry.onAbort)
    }
    this.emit({ type: 'question/resolved', conversationId: entry.conversationId, rpcId: entry.rpcId, outcome })
  }

  /** Never overwrite a live entry when the id generator collides. */
  private claimId(): string {
    const base = this.newId()
    if (!this.pending.has(base)) return base
    let suffix = 2
    while (this.pending.has(`${base}-${String(suffix)}`)) suffix += 1
    return `${base}-${String(suffix)}`
  }

  /** Listener exceptions must not break the table (a dead transport is not a failed question). */
  private emit(frame: QuestionFrame): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(frame)
      } catch {
        // Transport failures are reported by their owner; the channel stays coherent.
      }
    }
  }
}

const channels = new Map<string, QuestionChannel>()

/** Get (or create) the channel for one conversation. */
export function questionChannelFor(conversationId: string): QuestionChannel {
  const existing = channels.get(conversationId)
  if (existing !== undefined) return existing
  const channel = new QuestionChannel(conversationId)
  channels.set(conversationId, channel)
  return channel
}

/** Subscribe to frames of one conversation. */
export function subscribeQuestions(
  conversationId: string,
  listener: (frame: QuestionFrame) => void,
): () => void {
  return questionChannelFor(conversationId).subscribe(listener)
}

/** Outstanding frames of one conversation (pull transport). */
export function pendingQuestions(conversationId: string): QuestionFrame[] {
  return channels.get(conversationId)?.pendingFrames() ?? []
}

/**
 * Answer or close one frame.
 *
 * @param input - conversation, frame id and the user's response.
 * @returns the receipt; `not-pending` for unknown or already-settled frames.
 */
export function respondQuestion(input: {
  conversationId: string
  rpcId: string
  response: QuestionResponse
}): QuestionReceipt {
  const channel = channels.get(input.conversationId)
  if (channel === undefined) return { accepted: false, reason: 'not-pending' }
  return channel.respond(input.rpcId, input.response)
}

/** Cancel every pending question of one conversation (quarantine / cancel path). */
export function cancelQuestions(conversationId: string): void {
  channels.get(conversationId)?.cancelAll('the turn ended before the user answered')
}

/** Cancel every pending question; called when the plugin fiber unloads. */
export function cancelAllQuestions(): void {
  for (const channel of [...channels.values()]) channel.cancelAll()
  channels.clear()
}

/** Structural subset of the agent setup context used to add scoped tools. */
export interface AskUserToolContext {
  tools?: {
    register(definition: AskUserToolDefinition): (() => void) | void
  }
}

/** Shape expected by the agent-scoped tools registry (same as `web-tools.ts`). */
interface AskUserToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: Record<string, unknown>
    render(args: unknown, value: unknown): Array<{ type: 'text'; text: string }>
  }
  execute(args: unknown, exec: { signal?: AbortSignal }): Promise<string>
}

/**
 * Register `ask_user_question` on one agent scope.
 *
 * Registration failures are contained exactly like `registerWebTools`: a Host
 * without `tools` simply runs without this capability.
 */
export function registerAskUserTool(agentCtx: AskUserToolContext, conversationId: string): void {
  if (agentCtx.tools === undefined || typeof agentCtx.tools.register !== 'function') return
  try {
    agentCtx.tools.register(askUserTool(conversationId))
  } catch {
    // Optional capability: never fail agent creation because a tool cannot mount.
  }
}

/** The tool definition bound to one conversation channel. */
function askUserTool(conversationId: string): AskUserToolDefinition {
  return {
    name: ASK_USER_TOOL_NAME,
    description: ASK_USER_DESCRIPTION,
    parameters: ASK_USER_PARAMETERS as unknown as Record<string, unknown>,
    output: {
      schema: ASK_USER_OUTPUT_SCHEMA as unknown as Record<string, unknown>,
      render: (_args, value) => [{ type: 'text', text: String(value) }],
    },
    async execute(args, exec) {
      try {
        const questions = parseAskUserArgs(args)
        const answer = await questionChannelFor(conversationId).ask({
          questions,
          ...exec.signal === undefined ? {} : { signal: exec.signal },
        })
        return renderAnswer(answer)
      } catch (caught) {
        return failureJson(caught)
      }
    },
  }
}

/** Tool failures stay data: the model reads the code, the turn keeps running. */
function failureJson(caught: unknown): string {
  const code: QuestionErrorCode = isQuestionProtocolError(caught) ? caught.code : 'NO_PROVIDER'
  const name = caught instanceof Error ? caught.name : 'Error'
  const message = caught instanceof Error ? caught.message : String(caught)
  return JSON.stringify({ error: { name, code, message } })
}

/** Narrowing port for callers that only have `unknown` (routes, CLI). */
export function asAnswerBatch(value: unknown): AskUserAnswerBatch | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const answers = (value as Record<string, unknown>).answers
  if (!Array.isArray(answers)) return null
  const parsed: AskUserQuestionAnswer[] = []
  for (const entry of answers) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return null
    const record = entry as Record<string, unknown>
    if (typeof record.id !== 'string') return null
    if (!Array.isArray(record.selected) || !record.selected.every(label => typeof label === 'string')) return null
    if (record.custom !== undefined && typeof record.custom !== 'string') return null
    parsed.push({
      id: record.id,
      selected: record.selected as string[],
      ...record.custom === undefined ? {} : { custom: record.custom },
    })
  }
  return { answers: parsed }
}
