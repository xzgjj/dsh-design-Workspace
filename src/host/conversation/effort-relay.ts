/**
 * 思考档中继（reasoning effort relay）。
 *
 * vendor 的 `parseChatRequest` 只认 `model.provider/model`，不解析
 * `reasoningEffort`；而 `AgentRunInput` 支持该字段。挂载层在转发前把请求体里的
 * 档位记在会话上，组装回合时取走一次，既不修改 vendor，也不把它变成全局状态。
 *
 * 键是 conversationId；请求体里没带 id 时用空串占位，前后两步用的都是同一个键，
 * 因此不需要"空串回落到任意会话"的兜底——那种兜底会让任意会话冒领别人的档位。
 *
 * 不变式：一条流式回合无论最终走不走 agent，都要把档位取走。
 * 不取走就会留在表里，被同一会话的下一轮（可能是真正的 agent 回合）冒领，
 * 表现为"界面没选思考档，请求却带着上一轮的档位"。
 */
export class EffortRelay {
  private readonly pending = new Map<string, string>()

  /** 记下一次档位；非字符串、空白或过长一律忽略。 */
  remember(conversationId: unknown, effort: unknown): void {
    if (typeof effort !== 'string') return
    const value = effort.trim()
    if (value === '' || value.length > 32) return
    const key = typeof conversationId === 'string' ? conversationId : ''
    this.pending.set(key, value)
  }

  /** 取走并清除；没有则返回 undefined。 */
  take(conversationId: string | undefined): string | undefined {
    const key = conversationId ?? ''
    const value = this.pending.get(key)
    if (value !== undefined) this.pending.delete(key)
    return value
  }

  /**
   * 丢弃某个会话的待用档位；回合根本没跑起来时用，避免串到下一轮。
   *
   * 只清精确键：空串键属于"请求体没带 id"的那一条回合，不能被别的会话顺手删掉。
   */
  forget(conversationId: unknown): void {
    const key = typeof conversationId === 'string' ? conversationId : ''
    this.pending.delete(key)
  }

  /** 当前待用条目数；测试用它断言没有残留，不在生产路径读取。 */
  get size(): number {
    return this.pending.size
  }
}
